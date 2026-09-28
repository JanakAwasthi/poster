// Probe: replay the forYouPage PostgREST query (src/lib/actions/feed.ts)
// exactly as loadFeedPage builds it, with a real session JWT.
// Usage: node scripts/probe-feed.mjs
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => {
  const m = env.match(new RegExp(`^${k}=(.+)$`, "m"));
  if (!m) throw new Error(`missing ${k} in .env.local`);
  return m[1].trim();
};
const URL_BASE = get("NEXT_PUBLIC_SUPABASE_URL");
const ANON = get("NEXT_PUBLIC_SUPABASE_ANON_KEY");

const COLUMNS = `
  id, creator_id, category_id, title, description,
  image_path, image_width, image_height,
  location_label, city, municipality, area,
  status, expires_at, created_at,
  like_count, comment_count, save_count, view_count,
  creator:profiles!posters_creator_id_fkey(
    id, username, full_name, avatar_url, is_verified
  ),
  category:categories!posters_category_id_fkey(
    id, slug, name, icon, color
  )
`.replace(/\s+/g, " ");

async function pwGrant(email, password) {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: ANON },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`password grant ${res.status}: ${await res.text()}`);
  const body = await res.json();
  return { token: body.access_token, user: body.user };
}

async function rest(path, token, params) {
  // encodeURIComponent (not URLSearchParams) so spaces go out as %20,
  // matching how postgrest-js encodes — form-encoding "+" is decoded
  // literally by PostgREST and breaks the select grammar.
  const qs = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const res = await fetch(`${URL_BASE}/rest/v1/${path}?${qs}`, {
    headers: { apikey: ANON, authorization: `Bearer ${token}` },
  });
  const text = await res.text();
  return { status: res.status, text };
}

const { token, user } = await pwGrant("sita.shrestha@example.com", "PosterDemo!2026");
console.log(`jwt ok for ${user.email}`);

const city = "Kathmandu";
const follows = await rest("follows", token, {
  select: "followee_id",
  follower_id: `eq.${user.id}`,
  limit: "500",
});
console.log(`follows: HTTP ${follows.status} body=${follows.text}`);

const followeeIds = follows.status === 200 ? JSON.parse(follows.text || "[]") : [];
const clauses = [
  ...followeeIds.map((r) => `creator_id.in.(${r.followee_id})`),
  `city.eq."${city}"`,
];
console.log(`or clauses: ${clauses.join(",") || "(none -> latest fallback)"}`);

// postgrest-js `select()` strips whitespace outside quotes before sending
// (PostgREST's select grammar rejects spaces), so mimic that here.
const params = {
  select: COLUMNS.replace(/\s+/g, ""),
  status: "eq.active",
  visibility: "eq.public",
  // postgrest-js `.or()` wraps the joined clauses in parens: or=(a,b)
  or: `(${clauses.join(",")})`,
  order: "created_at.desc,id.desc",
  limit: "11",
};
const page = await rest("posters", token, params);
if (page.status !== 200) {
  console.error(`forYOU FAILED HTTP ${page.status}: ${page.text}`);
  process.exit(1);
}
const rows = JSON.parse(page.text);
console.log(`forYOU rows: ${rows.length}`);
for (const r of rows.slice(0, 5)) {
  console.log(`  - [${r.city}] ${r.title} (creator ${r.creator?.full_name ?? "?"})`);
}
