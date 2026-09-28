// Probe: sign in via password grant and check every signed-in route.
//   node scripts/probe-app-routes.mjs
// Sita (role "user"): full app surface + moderation 404 gate.
// Admin (staff): /moderation renders the desk.
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const PROJECT_REF = new URL(URL_BASE).hostname.split(".")[0];
const BASE = get("NEXT_PUBLIC_SITE_URL");

async function login(email) {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: ANON },
    body: JSON.stringify({ email, password: "PosterDemo!2026" }),
  });
  if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
  const grant = await res.json();
  // auth-js persists JSON.stringify(session); expires_at (unix seconds) lets
  // the server client accept it without a refresh round-trip.
  const session = {
    access_token: grant.access_token,
    token_type: grant.token_type,
    expires_in: grant.expires_in,
    expires_at: Math.floor(Date.now() / 1000) + grant.expires_in,
    refresh_token: grant.refresh_token,
    user: grant.user,
  };
  return `sb-${PROJECT_REF}-auth-token=${JSON.stringify(session)}`;
}

let failed = false;

async function check(cookie, [path, expected, marker]) {
  const page = await fetch(BASE + path, { redirect: "manual", headers: { cookie } });
  const status = page.status;
  const html = status >= 300 && status < 400 ? "" : await page.text();

  const errorMarker =
    html.includes("Application error") || html.includes("Internal Server Error");
  const markerOk =
    marker === undefined || marker === null || html.includes(marker) || status !== 200;
  // /messages: seeded conversation OR empty state both acceptable.
  const contentOk =
    path !== "/messages" ||
    html.includes("No conversations yet") ||
    html.includes("Ram");

  const ok = status === expected && !errorMarker && markerOk && contentOk;
  if (!ok) failed = true;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${status} (want ${expected})  ${path}` +
      (errorMarker ? "  [error marker]" : "") +
      (marker && status === 200 && !markerOk ? `  [missing: ${marker}]` : ""),
  );
}

const sita = await login("sita.shrestha@example.com");

// [path, expected status, optional "must contain" marker on 200]
const SITA_ROUTES = [
  ["/home", 200],
  ["/onboarding", 200],
  ["/saved", 200],
  ["/notifications", 200],
  ["/settings", 200],
  ["/create", 200],
  ["/applications", 200],
  ["/messages", 200, "Please share the exact location"], // seeded latest-message preview
  [
    "/messages/a4000000-0000-4000-8000-000000000001",
    200,
    "Namaste, is the room still available", // seeded first message
  ],
  ["/messages/00000000-0000-4000-8000-000000000099", 404],
  ["/messages/not-a-uuid", 404],
  ["/moderation", 404], // role "user" — desk must 404 for non-staff
  // Signed-in non-owner detail: renders the report actions (0009 batch).
  ["/poster/a2000000-0000-4000-8000-000000000008", 200, "Report notice"],
];

console.log("— sita.shrestha@example.com (role user) —");
for (const route of SITA_ROUTES) await check(sita, route);

const admin = await login("notices@poster.example.com");

console.log("— notices@poster.example.com (admin) —");
await check(admin, ["/moderation", 200, "Moderation desk"]);
await check(admin, ["/moderation", 200, "Open reports"]);
await check(admin, ["/moderation", 200, "Pending applications"]);
await check(admin, ["/messages", 200]);

process.exit(failed ? 1 : 0);
