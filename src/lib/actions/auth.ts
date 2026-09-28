"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Server-side sign-out for the marketing chrome (SiteHeader). Clears the
 * cookie session, flushes the cached layout, and drops back on the
 * signed-out wall — which is now the only place `/` renders.
 */
export async function signOutAction(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
