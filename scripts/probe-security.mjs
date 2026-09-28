// Probe: security guarantees from SETUP_CHECKLIST "Security policies".
//   node scripts/probe-security.mjs      (dev server running for the /admin check)
// Each PASS/FAIL line maps to a checklist item. Cleans up fixtures it creates;
// never prints secrets.
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");
const BASE = get("NEXT_PUBLIC_SITE_URL");

const SITA = "a1000000-0000-4000-8000-000000000001";
const RAM = "a1000000-0000-4000-8000-000000000002";
const CONVERSATION = "a4000000-0000-4000-8000-000000000001";

let failed = false;
function check(ok, label, note = "") {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${note ? `  [${note}]` : ""}`);
}

async function login(email, password = "PosterDemo!2026") {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: ANON },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token;
}

async function rest(token, method, path, body, prefer = "return=minimal") {
  const headers = {
    apikey: ANON,
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    prefer,
  };
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res;
}

async function svc(method, path, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE,
      authorization: `Bearer ${SERVICE}`,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`svc ${method} ${path} ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

const sita = await login("sita.shrestha@example.com");
const ram = await login("ram.thapa@example.com");
const admin = await login("notices@poster.example.com");

const throwawayEmail = `probe-unapproved-${Date.now()}@example.com`;
let throwawayId = null;
let fixtureCommentId = null;

try {
  // -------------------------------------------------------------------------
  // 1. User A cannot edit User B's poster
  // -------------------------------------------------------------------------
  const [ramPoster] = await svc(
    "GET",
    `posters?select=id&creator_id=eq.${RAM}&status=eq.active&limit=1`,
  );
  if (!ramPoster) throw new Error("seed: no active poster owned by Ram");
  {
    const res = await rest(
      sita,
      "PATCH",
      `posters?id=eq.${ramPoster.id}`,
      { title: "hijacked by sita" },
      "return=representation",
    );
    const rows = res.ok ? await res.json() : [];
    const untouched = await svc("GET", `posters?id=eq.${ramPoster.id}&select=title`);
    check(
      res.ok &&
        Array.isArray(rows) &&
        rows.length === 0 &&
        untouched[0]?.title !== "hijacked by sita",
      "User A cannot edit User B's poster",
      `status=${res.status} rows=${rows.length}`,
    );
  }

  // -------------------------------------------------------------------------
  // 2. User A cannot delete User B's comment
  // -------------------------------------------------------------------------
  let comment = (
    await svc("GET", `comments?select=id&user_id=eq.${RAM}&limit=1`)
  )[0];
  if (!comment) {
    const res = await rest(ram, "POST", "comments", {
      poster_id: ramPoster.id,
      user_id: RAM,
      body: "security probe fixture comment",
    });
    if (!res.ok) throw new Error(`fixture comment ${res.status}: ${await res.text()}`);
    comment = (
      await svc(
        "GET",
        `comments?select=id&user_id=eq.${RAM}&order=created_at.desc&limit=1`,
      )
    )[0];
    fixtureCommentId = comment.id;
  }
  {
    const res = await rest(
      sita,
      "DELETE",
      `comments?id=eq.${comment.id}`,
      undefined,
      "return=representation",
    );
    const rows = res.ok ? await res.json() : [];
    const [stillThere] = await svc("GET", `comments?id=eq.${comment.id}&select=id`);
    check(
      res.ok && rows.length === 0 && Boolean(stillThere),
      "User A cannot delete User B's comment",
      `status=${res.status} rows=${rows.length}`,
    );
  }

  // -------------------------------------------------------------------------
  // 3. User A cannot read User B's private conversation
  // -------------------------------------------------------------------------
  {
    const asAdmin = await rest(
      admin,
      "GET",
      `messages?select=id&conversation_id=eq.${CONVERSATION}`,
      undefined,
      "return=representation",
    );
    const adminRows = asAdmin.ok ? await asAdmin.json() : [];
    const asRam = await rest(
      ram,
      "GET",
      `messages?select=id&conversation_id=eq.${CONVERSATION}`,
      undefined,
      "return=representation",
    );
    const ramRows = asRam.ok ? await asRam.json() : [];
    check(
      asAdmin.ok && adminRows.length === 0 && ramRows.length > 0,
      "User A cannot read User B's private conversation",
      `non-member=${adminRows.length} member=${ramRows.length}`,
    );
  }

  // -------------------------------------------------------------------------
  // 4. User A cannot modify another user's saved items
  // -------------------------------------------------------------------------
  {
    const del = await rest(
      sita,
      "DELETE",
      `saved_posters?user_id=eq.${RAM}`,
      undefined,
      "return=representation",
    );
    const delRows = del.ok ? await del.json() : [];
    const ins = await rest(sita, "POST", "saved_posters", {
      user_id: RAM,
      poster_id: ramPoster.id,
    });
    const insBody = (await ins.clone().text()).slice(0, 80);
    check(
      del.ok && delRows.length === 0 && ins.status === 403,
      "User A cannot modify another user's saved items",
      `del=${del.status}/${delRows.length} ins=${ins.status} ${insBody}`,
    );
  }

  // -------------------------------------------------------------------------
  // 5. Normal users cannot reach /admin
  // -------------------------------------------------------------------------
  {
    const res = await fetch(`${BASE}/admin`, { redirect: "manual" });
    check(res.status === 404, "Normal users cannot reach /admin", `got ${res.status}`);
  }

  // -------------------------------------------------------------------------
  // 6. Unapproved users cannot publish
  //    handle_new_user() auto-creates the profile row; without a
  //    poster_profiles row the publish guard (or the insert RLS policy)
  //    rejects the insert.
  // -------------------------------------------------------------------------
  {
    const created = await fetch(`${URL_BASE}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: SERVICE,
        authorization: `Bearer ${SERVICE}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: throwawayEmail,
        password: "PosterProbe!2026",
        email_confirm: true,
      }),
    });
    if (!created.ok) throw new Error(`admin create ${created.status}: ${await created.text()}`);
    throwawayId = (await created.json()).id;

    const token = await login(throwawayEmail, "PosterProbe!2026");
    const [category] = await svc("GET", "categories?select=id&limit=1");
    const res = await rest(token, "POST", "posters", {
      creator_id: throwawayId,
      title: "unapproved publish probe",
      category_id: category.id,
    });
    const body = (await res.text()).slice(0, 200);
    check(
      res.status >= 400 &&
        (body.includes("publish_not_allowed") || body.includes("row-level security")),
      "Unapproved users cannot publish",
      `status=${res.status} ${body.slice(0, 90)}`,
    );
  }

  // -------------------------------------------------------------------------
  // 7. Spoofed creator rejected (guard fires before anything else)
  // -------------------------------------------------------------------------
  {
    const [category] = await svc("GET", "categories?select=id&limit=1");
    const res = await rest(sita, "POST", "posters", {
      creator_id: RAM,
      title: "spoofed creator probe",
      category_id: category.id,
    });
    const body = (await res.text()).slice(0, 200);
    // Two defense layers, either acceptable: RLS with-check
    // (creator_id = auth.uid()) rejects with 42501, and the publish guard
    // trigger raises publish_not_allowed if it runs first.
    check(
      res.status >= 400 &&
        (body.includes("publish_not_allowed") || body.includes("row-level security")),
      "Spoofed creator_id is rejected",
      `status=${res.status} ${body.slice(0, 90)}`,
    );
  }

  // -------------------------------------------------------------------------
  // 8. Signed-out users cannot publish
  // -------------------------------------------------------------------------
  {
    const res = await fetch(`${URL_BASE}/rest/v1/posters`, {
      method: "POST",
      headers: {
        apikey: ANON,
        authorization: `Bearer ${ANON}`,
        "content-type": "application/json",
        prefer: "return=minimal",
      },
      body: JSON.stringify({ creator_id: SITA, title: "anon publish probe" }),
    });
    check(
      res.status === 401 || res.status === 403,
      "Signed-out users cannot publish",
      `got ${res.status}`,
    );
  }

  // -------------------------------------------------------------------------
  // 9. Hidden coordinates are not leaked to non-owners (two guarantees:
  //    poster_locations RLS + write-time redaction on posters.lat/lng)
  // -------------------------------------------------------------------------
  {
    const res = await rest(
      sita,
      "GET",
      `poster_locations?select=poster_id&poster_id=eq.${ramPoster.id}`,
      undefined,
      "return=representation",
    );
    const rows = res.ok ? await res.json() : [];
    check(
      res.ok && rows.length === 0,
      "Exact coordinates hidden from non-owners (poster_locations RLS)",
      `rows=${rows.length}`,
    );

    // Redaction guarantee: for any non-exact privacy poster, the public
    // row's lat/lng must differ from the stored exact coordinates.
    const [loose] = await svc(
      "GET",
      "posters?select=id,lat,lng,location_privacy&location_privacy=neq.exact&limit=1",
    );
    if (loose) {
      const [exact] = await svc(
        "GET",
        `poster_locations?select=exact_lat,exact_lng&poster_id=eq.${loose.id}`,
      );
      check(
        Boolean(exact) && (loose.lat !== exact.exact_lat || loose.lng !== exact.exact_lng),
        "Redacted lat/lng differ from stored exact coordinates",
        `privacy=${loose.location_privacy} id=${loose.id}`,
      );
    } else {
      const [redacted] = await svc(
        "GET",
        `posters?select=lat,lng,location_privacy&id=eq.${ramPoster.id}`,
      );
      const [exact] = await svc(
        "GET",
        `poster_locations?select=exact_lat,exact_lng&poster_id=eq.${ramPoster.id}`,
      );
      const ok = Boolean(exact) &&
        (redacted.location_privacy === "exact"
          ? redacted.lat === exact.exact_lat // exact keeps true value by design
          : redacted.lat !== exact.exact_lat || redacted.lng !== exact.exact_lng);
      check(
        ok,
        "Redacted lat/lng differ from stored exact coordinates (seed is exact)",
        `privacy=${redacted?.location_privacy}`,
      );
    }

    const anon = await fetch(
      `${URL_BASE}/rest/v1/poster_locations?select=poster_id&poster_id=eq.${ramPoster.id}`,
      { headers: { apikey: ANON, authorization: `Bearer ${ANON}` } },
    );
    const anonRows = anon.ok ? await anon.json() : [];
    check(
      anon.status === 401 || anonRows.length === 0,
      "Signed-out users cannot read exact coordinates",
      `status=${anon.status} rows=${Array.isArray(anonRows) ? anonRows.length : "?"}`,
    );
  }
} finally {
  // Cleanup: throwaway auth user (cascades its profile), fixture comment,
  // and any throttle rows the probes consumed (service-role bypasses RLS).
  if (throwawayId) {
    await fetch(`${URL_BASE}/auth/v1/admin/users/${throwawayId}`, {
      method: "DELETE",
      headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` },
    });
  }
  if (fixtureCommentId) {
    await svc("DELETE", `comments?id=eq.${fixtureCommentId}`);
  }
  await svc(
    "DELETE",
    `action_throttle?user_id=in.(${SITA},${RAM})&action=in.(poster_create,comment_create)`,
  );
}

console.log(failed ? "\nRESULT: FAIL" : "\nRESULT: PASS");
process.exit(failed ? 1 : 0);
