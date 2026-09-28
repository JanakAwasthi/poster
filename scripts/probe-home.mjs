// Probe: sign in via password grant, forge the @supabase/ssr session cookie,
// and fetch /home the way a logged-in browser would.
// Usage: node scripts/probe-home.mjs
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const PROJECT_REF = new URL(URL_BASE).hostname.split(".")[0];

const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { "content-type": "application/json", apikey: ANON },
  body: JSON.stringify({ email: "sita.shrestha@example.com", password: "PosterDemo!2026" }),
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

const cookieName = `sb-${PROJECT_REF}-auth-token`;
  const page = await fetch(`${get("NEXT_PUBLIC_SITE_URL")}/home`, {
  redirect: "manual",
  headers: { cookie: `${cookieName}=${JSON.stringify(session)}` },
});
const html = await page.text();
console.log(`HTTP ${page.status} (location: ${page.headers.get("location") ?? "-"})`);
console.log(`bytes: ${html.length}`);

const count = (re) => (html.match(re) ?? []).length;
console.log(`notice cards: ${count(/class="[^"]*notice/g)}`);
console.log(`"For you" label: ${count(/For you/g)}`);
console.log(`"Sita" welcome: ${count(/Sita/g)}`);
console.log(`tabs (Trending/Nearby): ${count(/Trending/g)}/${count(/Nearby/g)}`);
console.log(`sign-in prompt: ${count(/Sign in/g)}`);
if (html.includes("Application error") || html.includes("Internal Server Error")) {
  console.error("PAGE ERROR MARKER FOUND");
  process.exit(1);
}
