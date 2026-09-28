import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { supabaseAnonKey, supabaseUrl } from "./env";

export type BrowserSupabase = SupabaseClient<Database, "public">;

let cached: BrowserSupabase | undefined;

/**
 * Supabase client for Client Components, browser event handlers and Route
 * Handlers that must act as the signed-in user.
 *
 * Singleton per browser tab: `createBrowserClient` already defaults to
 * `isSingleton`, and we cache the result so the auth state machine is not
 * constructed twice (which causes double token refreshes).
 *
 * Must only be called from client code — importing this module from a Server
 * Component will not fail loudly, it will just never persist a session.
 */
export function getBrowserClient(): BrowserSupabase {
  if (cached) return cached;

  cached = createBrowserClient<Database>(supabaseUrl(), supabaseAnonKey(), {
    isSingleton: true,
  });

  return cached;
}
