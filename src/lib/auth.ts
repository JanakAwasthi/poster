import { cache } from "react";
import { redirect } from "next/navigation";

import type { ProfileRow } from "@/lib/db-types";
import { createServerSupabase, type ServerSupabase } from "@/lib/supabase/server";

/**
 * One session handle per request.
 *
 * Every Server Component, Server Action and Route Handler builds its own
 * cookie-bound client, so this is safe to memoise with React `cache` — the
 * memoisation never escapes a single render/action.
 */
export type AuthSession = {
  supabase: ServerSupabase;
  userId: string;
  profile: ProfileRow | null;
};

/** Session state for any request, signed in or not. */
export type Viewer = {
  supabase: ServerSupabase;
  userId: string | null;
  profile: ProfileRow | null;
};

export const getViewer = cache(async (): Promise<Viewer> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  const userId = !error && data.user ? data.user.id : null;

  let profile: ProfileRow | null = null;
  if (userId) {
    const { data: row } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    profile = row;
  }

  return { supabase, userId, profile };
});

export async function getAuth(): Promise<AuthSession | null> {
  const viewer = await getViewer();
  if (!viewer.userId) return null;
  return {
    supabase: viewer.supabase,
    userId: viewer.userId,
    profile: viewer.profile,
  };
}

/** Signed-in only. Redirects (never throws) so callers can use it anywhere. */
export async function requireAuth(): Promise<AuthSession> {
  const session = await getAuth();
  if (!session) redirect("/login");
  return session;
}

/**
 * Result of a Server Action that must not throw on failure: Server Functions
 * surface errors to the client as an opaque 500 unless we return them.
 * Default `object` = "no payload fields" — a bare `{ ok: true }` must pass,
 * which `Record<string, never>` would reject (its index signature swallows
 * `ok` itself).
 */
export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

export function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

/**
 * Auth check for Server Actions, where a redirect would be swallowed by the
 * action POST. Returns `null` when signed out so the caller can reply with a
 * friendly payload the client turns into a login prompt.
 */
export async function authOrNull(): Promise<AuthSession | null> {
  return getAuth();
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
