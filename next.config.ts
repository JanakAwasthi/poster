import type { NextConfig } from "next";

/**
 * Security headers applied to every response.
 *
 * CSP note: this is intentionally broad enough to run the app unmodified —
 * Next.js injects inline bootstrap scripts, Tailwind and Leaflet inject inline
 * styles, and Supabase lives on its own origin. It still blocks the categories
 * that actually get people pwned (framing, plugin content, cross-origin form
 * posts, unexpected script origins).
 *
 * Realtime needs the websocket, Supabase Storage/GoTrue/PostgREST need
 * `connect-src`, and map tiles need `img-src`. If you swap map providers,
 * update `img-src` to match.
 */
const isDev = process.env.NODE_ENV === "development";

const tileOrigin = (() => {
  try {
    const raw =
      process.env.NEXT_PUBLIC_MAP_TILE_URL ??
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    return new URL(raw.replace(/\{[zxy]\}/g, "0")).origin;
  } catch {
    return "https://tile.openstreetmap.org";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' blob: data: https://*.supabase.co ${tileOrigin} https://*.tile.openstreetmap.org https://*.tile-cdn.thunderforest.com`,
  "media-src 'self'",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // camera: capture posters. geolocation: "use my location" on the composer.
    value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

// Only meaningful over HTTPS; skipped locally so `next start` on http:// is
// unaffected.
if (process.env.NODE_ENV === "production") {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  });
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  images: {
    // Poster images are proxied through /api/image with a bucket/path query
    // string. Next 16 blocks local query strings unless the pattern is
    // declared (omitting `search` allows any search on that pathname).
    localPatterns: [{ pathname: "/api/image" }],
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "tile.openstreetmap.org" },
    ],
  },
};

export default nextConfig;
