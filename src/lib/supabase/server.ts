import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { supabaseAnonKey, supabaseUrl } from "./env";

export type ServerSupabase = SupabaseClient<Database, "public">;

/**
 * Supabase client bound to the current request's cookies.
 *
 * Call it once per Server Component / Server Action / Route Handler render and
 * never cache the result — a client shared across requests would leak one
 * user's session into another's.
 *
 * Cookie writes are wrapped in try/catch because `cookies().set()` throws
 * during a Server Component render (you can only mutate the response from a
 * Server Action or Route Handler). Refreshing an expired session is handled in
 * `src/proxy.ts`, which runs before rendering and CAN write cookies.
 */
export async function createServerSupabase(): Promise<ServerSupabase> {
  const cookieStore = await cookies();

  return createServerClient<Database>(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Render-time write: ignored. proxy.ts owns session refresh.
        }
      },
    },
  });
}
