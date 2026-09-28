import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/safe-next-path";

/**
 * Runs before every matched request.
 *
 * Two jobs, in strict order:
 *   1. Refresh the Supabase session and write the rotated cookies back onto the
 *      response. This MUST happen before any `await` of ours, because a rotated
 *      token is only persisted here — Server Components cannot write cookies.
 *   2. Redirect signed-out users away from pages that require an account, and
 *      signed-in users away from `/login` and `/signup`.
 *
 * This is a convenience layer only. Every Server Function and Route Handler
 * still calls `supabase.auth.getUser()` itself — a Server Function can be
 * posted to from a path the matcher does not cover.
 */

/** Pages that need an account. `/home` and `/explore` are gated too — the
 *  wall is members-only now, so signed-out visitors bounce to /login with a
 *  `next` back to where they were headed. Every page still guards its own
 *  data. */
const PROTECTED_PREFIXES = [
  "/home",
  "/explore",
  "/create",
  "/messages",
  "/notifications",
  "/saved",
  "/settings",
  "/applications",
  "/moderation",
  "/onboarding",
];

/** Pages a signed-in user should never see again. */
const AUTH_ONLY_PREFIXES = ["/login", "/signup", "/forgot-password"];

function matches(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Not configured yet (first run before .env.local exists). Let the page
  // render so the developer sees the same "missing variable" error the app
  // code throws, instead of a silent redirect loop.
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        // Drop the previous response so we do not stack Set-Cookie headers on
        // a response that will be thrown away.
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        // Refreshed sessions must never be cached by the CDN or the browser.
        response.headers.set(
          "Cache-Control",
          "private, no-cache, no-store, must-revalidate"
        );
      },
    },
  });

  // `getClaims()` reads the session (refreshing it if the access token has
  // expired) and verifies the signature. No round trip for the common case.
  const { data, error } = await supabase.auth.getClaims();
  const isAuthenticated = !error && Boolean(data?.claims);

  const { pathname, search } = request.nextUrl;

  // PKCE callbacks (email confirmation, password reset, OAuth) arrive as
  // `?code=...`. The browser client only auto-exchanges the code when the
  // landing page is public — a guarded target like `/onboarding` used to
  // bounce the link to `/login` first and the code never ran. The code
  // verifier lives in these same cookies, so exchange it here, then continue
  // to the same URL minus the one-time code.
  if (request.nextUrl.searchParams.has("code")) {
    const code = request.nextUrl.searchParams.get("code") ?? "";
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    const cleanUrl = new URL(request.url);
    cleanUrl.search = "";
    request.nextUrl.searchParams.forEach((value, key) => {
      if (key !== "code" && key !== "verified") {
        cleanUrl.searchParams.set(key, value);
      }
    });
    // The signup confirmation link targets /onboarding — flag the fresh
    // confirmation so the page can show its "verified" toast.
    if (pathname === "/onboarding" && !exchangeError) {
      cleanUrl.searchParams.set("verified", "1");
    }

    const redirect = NextResponse.redirect(cleanUrl);
    // Carry the cookies the exchange just wrote (new session, consumed
    // verifier) onto the redirect — a bare NextResponse would drop them.
    response.cookies
      .getAll()
      .forEach((cookie) => redirect.cookies.set(cookie));
    const cacheControl = response.headers.get("Cache-Control");
    if (cacheControl) {
      redirect.headers.set("Cache-Control", cacheControl);
    }
    return redirect;
  }

  if (isAuthenticated && matches(pathname, AUTH_ONLY_PREFIXES)) {
    const next = request.nextUrl.searchParams.get("next");
    // Signed-in users have no business on the auth pages — send them to
    // their wall, not the signed-out landing `/` now redirects away from.
    const destination = safeNextPath(next) ?? "/home";
    return NextResponse.redirect(new URL(destination, request.url));
  }

  if (!isAuthenticated && matches(pathname, PROTECTED_PREFIXES)) {
    const loginUrl = new URL("/login", request.url);
    const target = `${pathname}${search}`;
    if (safeNextPath(target) && target !== "/") {
      loginUrl.searchParams.set("next", target);
    }
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  // Static assets and the favicon have no session to refresh.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
