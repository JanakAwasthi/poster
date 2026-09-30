// Probe: read-only checks the mobile client will depend on.
//
//   1. Does RPC soft_delete_comment exist in the live database?  (D1)
//   2. Are the RPCs the mobile app calls exposed by PostgREST?
//   3. Which core tables does the live schema expose?  (0013 coverage)
//
// Everything here is a GET against PostgREST's read-only OpenAPI document —
// no rows are written, no RPCs are invoked. Output is PASS/FAIL only;
// secrets from .env.local are never printed.
//
// Usage: node scripts/probe-mobile-backend.mjs
//
// The PostgREST OpenAPI document is only served to the service_role key
// (same as probe-detail.mjs); it is used here purely as a read-only catalog
// of functions/tables. Nothing is written and the key is never printed.
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const SERVICE = get("SUPABASE_SERVICE_ROLE_KEY");

let failures = 0;
const check = (label, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures += 1;
};

const res = await fetch(`${URL_BASE}/rest/v1/`, {
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "content-type": "application/json" },
});
if (!res.ok) throw new Error(`OpenAPI fetch ${res.status}: ${await res.text()}`);
const doc = await res.json();
const paths = Object.keys(doc.paths ?? {});
const defs = Object.keys(doc.definitions ?? {});

// --- D1: comment soft delete -------------------------------------------------
check(
  "RPC soft_delete_comment exists (D1)",
  paths.includes("/rpc/soft_delete_comment"),
  paths.includes("/rpc/soft_delete_comment") ? "" : "missing from live database",
);

// --- RPCs mobile calls directly ---------------------------------------------
const requiredRpcs = [
  "get_or_create_conversation",
  "record_poster_view",
  "record_interaction",
  "check_rate_limit",
  "search_posters",
  "nearby_posters",
];
for (const name of requiredRpcs) {
  check(`RPC ${name} exposed`, paths.includes(`/rpc/${name}`));
}

// --- tables mobile reads/writes ---------------------------------------------
const requiredTables = [
  "profiles",
  "user_preferences",
  "posters",
  "poster_locations",
  "poster_likes",
  "saved_posters",
  "follows",
  "comments",
  "comment_likes",
  "conversations",
  "conversation_participants",
  "messages",
  "message_reactions",
  "notifications",
  "reports",
  "categories",
  "poster_applications",
  "poster_profiles",
  "verification_requests",
  "push_tokens",
];
for (const t of requiredTables) {
  const present = defs.includes(t);
  // push_tokens does not exist yet (Phase 7) — report without failing.
  if (t === "push_tokens") {
    console.log(`${present ? "INFO" : "INFO"}  table push_tokens ${present ? "already exists" : "not present (expected — created in Phase 7)"}`);
    continue;
  }
  check(`table ${t} exposed`, present);
}

// --- publication hint (best effort, no database access required) -------------
// PostgREST cannot read pg_publication_tables; the definitive check is the
// read-only SELECT in MOBILE_STATUS.md (§D9) that a human runs in the
// Supabase SQL Editor.
console.log("INFO  realtime publication cannot be read over REST — run the D9 SELECT from MOBILE_STATUS.md in the SQL Editor");

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
