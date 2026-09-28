// Functional probe: the report insert path (constraints + throttle) and the
// tap-counter trigger from 0009. Runs against the live project.
//   node scripts/probe-report-counter.mjs
// Verifies, then cleans up after itself: test rows deleted, share_count
// restored, rate-limit quota refunded. Never prints secrets.
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");

const SITA = "a1000000-0000-4000-8000-000000000001";

let failed = false;
function check(ok, label, note = "") {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${note ? `  [${note}]` : ""}`);
}

async function rest(key, method, path, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res;
}

async function login(email) {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: ANON },
    body: JSON.stringify({ email, password: "PosterDemo!2026" }),
  });
  if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token;
}

async function user(method, path, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON,
      authorization: `Bearer ${sitaToken}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res;
}

async function svcGet(path) {
  const res = await rest(SERVICE, "GET", path);
  if (!res.ok) throw new Error(`svc GET ${path} ${res.status}: ${await res.text()}`);
  return res.json();
}

const sitaToken = await login("sita.shrestha@example.com");

// ---------------------------------------------------------------------------
// Arrange: an active poster Sita does not own, and its current counters.
// ---------------------------------------------------------------------------
const [target] = await svcGet(
  `posters?select=id,creator_id&status=eq.active&creator_id=neq.${SITA}` +
    "&order=created_at.asc&limit=1",
);
if (!target) throw new Error("no active poster owned by someone else (seed?)");
const [before] = await svcGet(`posters?id=eq.${target.id}&select=share_count,like_count`);
const t0 = new Date().toISOString();
console.log(`target poster ${target.id}  share_count=${before.share_count}`);

try {
  // ---------------------------------------------------------------------------
  // Reports: insert, duplicate, self-report — the three DB guarantees the
  // submitReport action relies on.
  // ---------------------------------------------------------------------------
  const reportBody = {
    reporter_id: SITA,
    target_type: "poster",
    target_id: target.id,
    reason: "spam",
    details: "functional probe",
  };
  const first = await user("POST", "reports", reportBody);
  check(first.status === 201, "report insert", `got ${first.status}`);

  const dup = await user("POST", "reports", reportBody);
  check(dup.status === 409, "duplicate report rejected", `got ${dup.status}`);

  const self = await user("POST", "reports", {
    reporter_id: SITA,
    target_type: "user",
    target_id: SITA,
    reason: "spam",
  });
  const selfBody = await self.text();
  check(
    self.status >= 400 && selfBody.includes("report_not_self"),
    "self user-report rejected by constraint",
    `got ${self.status}: ${selfBody.slice(0, 160)}`,
  );

  // ---------------------------------------------------------------------------
  // Tap counters: share increments via 0009; 'like' is untouched (its counter
  // lives on poster_likes); service role can still restore the value past
  // trg_posters_protect.
  // ---------------------------------------------------------------------------
  const share = await user("POST", "rpc/record_interaction", {
    p_poster: target.id,
    p_kind: "share",
    p_meta: {},
  });
  const [afterShare] = await svcGet(`posters?id=eq.${target.id}&select=share_count`);
  check(
    share.ok && afterShare.share_count === before.share_count + 1,
    "share interaction increments share_count",
    `rpc ${share.status}, ${before.share_count} -> ${afterShare.share_count}`,
  );

  const like = await user("POST", "rpc/record_interaction", {
    p_poster: target.id,
    p_kind: "like",
    p_meta: {},
  });
  const [afterLike] = await svcGet(
    `posters?id=eq.${target.id}&select=share_count,like_count`,
  );
  check(
    like.ok &&
      afterLike.share_count === before.share_count + 1 &&
      afterLike.like_count === before.like_count,
    "like interaction touches neither counter",
    `rpc ${like.status}`,
  );
} finally {
  // ---------------------------------------------------------------------------
  // Cleanup: remove probe rows, refund throttle quota, restore counters.
  // ---------------------------------------------------------------------------
  const delReport = await rest(
    SERVICE,
    "DELETE",
    `reports?reporter_id=eq.${SITA}&target_id=eq.${target.id}`,
  );
  const delThrottle = await rest(
    SERVICE,
    "DELETE",
    `action_throttle?user_id=eq.${SITA}&action=eq.report_create`,
  );
  const delInteractions = await rest(
    SERVICE,
    "DELETE",
    `poster_interactions?poster_id=eq.${target.id}&user_id=eq.${SITA}` +
      `&created_at=gte.${encodeURIComponent(t0)}`,
  );
  const restore = await rest(
    SERVICE,
    "PATCH",
    `posters?id=eq.${target.id}`,
    { share_count: before.share_count },
  );

  const [leftovers] = await svcGet(
    `posters?id=eq.${target.id}&select=share_count,like_count`,
  );
  check(delReport.ok, "probe report deleted", `got ${delReport.status}`);
  check(delThrottle.ok, "throttle quota refunded", `got ${delThrottle.status}`);
  check(delInteractions.ok, "probe interactions deleted", `got ${delInteractions.status}`);
  check(restore.ok, "share_count restored", `got ${restore.status}`);
  check(
    leftovers.share_count === before.share_count &&
      leftovers.like_count === before.like_count,
    "counters match pre-probe values",
    `${leftovers.share_count}/${leftovers.like_count}`,
  );
}

console.log(failed ? "RESULT: FAIL" : "RESULT: PASS");
process.exit(failed ? 1 : 0);
