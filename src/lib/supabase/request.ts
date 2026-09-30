import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";

import { createAdminClient } from "./admin";
import type { Database } from "./database.types";
import { supabaseAnonKey, supabaseUrl } from "./env";
import { createServerSupabase, type ServerSupabase } from "./server";

/** Authenticated identity plus a client bound to it (RLS applies as that user). */
export type RouteSession = {
  user: User;
  supabase: ServerSupabase;
};

/**
 * Verified session for Route Handlers, from either credential the platform
 * accepts (cookie first, then `Authorization: Bearer <access_token>`), plus a
 * database client acting as that user:
 *
 *   - Cookie callers get the request's cookie-bound client, exactly as the
 *     web app builds it.
 *   - Bearer callers (the Android app sends its Supabase access token; it has
 *     no cookies) get an anon-key client with the token attached globally,
 *     so every query runs under RLS as that user.
 *
 * The header value is never trusted blind: it is verified against
 * `auth/v1/user` with the anon key, exactly like a cookie session would be.
 * Returns null when neither credential proves a session; routes translate
 * that into 401.
 */
export async function getRouteSession(
  request: Request,
): Promise<RouteSession | null> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) return { user, supabase };

  const header = request.headers.get("authorization") ?? "";
  const token = /^bearer\s+/i.test(header) ? header.replace(/^bearer\s+/i, "").trim() : "";
  if (!token) return null;

  const verify = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await verify.auth.getUser(token);
  if (error || !data.user) return null;

  const bearer = createClient<Database, "public">(supabaseUrl(), supabaseAnonKey(), {
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  return { user: data.user, supabase: bearer };
}

/**
 * Identity for Route Handlers, from either credential the platform accepts:
 *
 *   1. The web session cookie (existing behaviour, checked first) — the
 *      deployed Next.js app and its next/image optimizer pass cookies, and
 *      nothing about them changes.
 *   2. `Authorization: Bearer <access_token>` — the Android app has no
 *      cookies; it sends the Supabase access token from its own session.
 *
 * Returns null when neither credential proves a session; routes translate
 * that into 401.
 */
export async function getRouteUser(request: Request): Promise<User | null> {
  return (await getRouteSession(request))?.user ?? null;
}

/**
 * Profile role (`member`/`moderator`/`admin`) for an authenticated user.
 * Uses the same admin client the Route Handlers already use to read the
 * poster row; roles are public data (`profiles_select` is `using (true)`),
 * so this leaks nothing and works for cookie and Bearer callers alike.
 */
export async function getRouteRole(userId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  return data?.role ?? null;
}
