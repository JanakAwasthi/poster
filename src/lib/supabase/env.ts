/**
 * Browser-safe environment accessors.
 *
 * Every `process.env.NEXT_PUBLIC_*` read below is a *literal* member access so
 * Next.js can inline it at build time. Never refactor these into a loop or a
 * computed key — dynamic lookups are NOT inlined and resolve to `undefined` in
 * the browser.
 *
 * Nothing here throws at module scope: evaluating env during import would blow
 * up during `next build` prerendering. Validation happens on first use.
 */

function requirePublic(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing environment variable: ${name}. Copy .env.example to .env.local ` +
        `and fill in the value. See SETUP.md section 1.`
    );
  }
  return value;
}

/** Supabase project URL, e.g. `https://abcdef.supabase.co`. */
export function supabaseUrl(): string {
  return requirePublic(
    "NEXT_PUBLIC_SUPABASE_URL",
    process.env.NEXT_PUBLIC_SUPABASE_URL
  );
}

/** Supabase anon (publishable) key. Safe for the browser — RLS does the work. */
export function supabaseAnonKey(): string {
  return requirePublic(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** Canonical deployment URL. Used for share links and OAuth redirects. */
export function siteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

/** OpenStreetMap raster tile template. */
export function mapTileUrl(): string {
  return (
    process.env.NEXT_PUBLIC_MAP_TILE_URL ||
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
  );
}

/** Attribution HTML required by the OSM tile usage policy. */
export function mapAttribution(): string {
  return (
    process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  );
}
