import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";

export type AdminSupabase = SupabaseClient<Database, "public">;

/**
 * Supabase client authenticated with the service role key.
 *
 * THIS BYPASSES ROW LEVEL SECURITY. Rules for using it:
 *   1. Server only. Importing this file from a client component is a security
 *      incident, hence the runtime guard below.
 *   2. Never log the key, never put it in a `NEXT_PUBLIC_*` variable.
 *   3. Use it only where a real human cannot be the caller: background jobs
 *      (`pg_cron`/`/api/cron/*`), admin moderation routes, and system-created
 *      rows such as notifications.
 *   4. Prefer `createServerSupabase()` for anything a user is doing.
 *
 * There is no `server-only` package installed, so this guard is the safety net.
 */
export function createAdminClient(): AdminSupabase {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminClient() was called in the browser. The service role key " +
        "must never ship to the client."
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      "Missing environment variable: NEXT_PUBLIC_SUPABASE_URL. See SETUP.md section 1."
    );
  }
  if (!serviceKey) {
    throw new Error(
      "Missing environment variable: SUPABASE_SERVICE_ROLE_KEY. " +
        "Set it in .env.local (local dev) or your host's environment settings."
    );
  }

  return createClient<Database>(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
