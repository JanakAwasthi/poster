// Probe: run the exact forYouPage select through supabase-js and print
// the URL postgrest-js actually sends, to compare against a hand-built one.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const get = (k) => env.match(new RegExp(`^${k}=(.+)$`, "m"))[1].trim();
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

const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { "content-type": "application/json", apikey: ANON },
  body: JSON.stringify({ email: "sita.shrestha@example.com", password: "PosterDemo!2026" }),
});
const { access_token, user } = await res.json();

const sb = createClient(URL_BASE, ANON, {
  global: {
    fetch: async (url, opts) => {
      console.log("URL:", String(url));
      return fetch(url, opts);
    },
  },
  headers: { authorization: `Bearer ${access_token}` },
});

const { data, error } = await sb
  .from("posters")
  .select(COLUMNS)
  .eq("status", "active")
  .eq("visibility", "public")
  .or('creator_id.in.(a1000000-0000-4000-8000-000000000002),city.eq."Kathmandu"')
  .order("created_at", { ascending: false })
  .order("id", { ascending: false })
  .limit(11);

if (error) {
  console.error("ERROR:", JSON.stringify(error));
  process.exit(1);
}
console.log(`rows: ${data.length}`);
console.log(`viewer: ${user.email}`);
