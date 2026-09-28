"use server";

import { z } from "zod";

import { fail, requireAuth, type ActionResult } from "@/lib/auth";
import type { Database } from "@/lib/supabase/database.types";

type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];
type PrefsInsert = Database["public"]["Tables"]["user_preferences"]["Insert"];

const settingsSchema = z.object({
  fullName: z.string().trim().max(80, "That name is too long.").optional(),
  bio: z
    .string()
    .trim()
    .max(500, "Keep your bio under 500 characters.")
    .optional(),
  city: z.string().trim().max(60, "That city name is too long.").optional(),
  municipality: z
    .string()
    .trim()
    .max(60, "That municipality name is too long.")
    .optional(),
  area: z.string().trim().max(60, "That area name is too long.").optional(),
  showPhone: z.boolean(),
  allowMessagesFrom: z.enum(["everyone", "following", "nobody"]),
});

export type SettingsInput = z.input<typeof settingsSchema>;

/**
 * Profile fields + privacy controls in one round-trip. Text fields treat
 * `""` as "cleared" (null) so the form can round-trip nullable columns.
 * Theme is deliberately absent until the root layout learns to honour it.
 */
export async function saveSettings(
  input: SettingsInput,
): Promise<ActionResult> {
  const session = await requireAuth();

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid");
  }
  const values = parsed.data;

  const profileUpdate: ProfileUpdate = {
    full_name: values.fullName || null,
    bio: values.bio || null,
    city: values.city || null,
    municipality: values.municipality || null,
    area: values.area || null,
  };
  const { error: profileError } = await session.supabase
    .from("profiles")
    .update(profileUpdate)
    .eq("id", session.userId);
  if (profileError) return fail("error");

  const prefs: PrefsInsert = {
    user_id: session.userId,
    show_phone: values.showPhone,
    allow_messages_from: values.allowMessagesFrom,
  };
  const { error: prefsError } = await session.supabase
    .from("user_preferences")
    .upsert(prefs, { onConflict: "user_id" });
  if (prefsError) return fail("error");

  return { ok: true };
}

/**
 * Point profiles.avatar_url at a freshly uploaded `avatars` path. The path
 * must sit in the caller's own namespace — /api/upload wrote it there, and
 * nothing else may be routable as someone's face.
 */
export async function setAvatar(path: string): Promise<ActionResult> {
  const session = await requireAuth();
  const trimmed = path.trim();
  if (!trimmed.startsWith(`${session.userId}/`) || trimmed.includes("..")) {
    return fail("invalid_path");
  }
  const { error } = await session.supabase
    .from("profiles")
    .update({ avatar_url: trimmed })
    .eq("id", session.userId);
  if (error) return fail("error");
  return { ok: true };
}

export async function removeAvatar(): Promise<ActionResult> {
  const session = await requireAuth();
  const { error } = await session.supabase
    .from("profiles")
    .update({ avatar_url: null })
    .eq("id", session.userId);
  if (error) return fail("error");
  return { ok: true };
}

/**
 * Password change runs through auth.updateUser on the cookie session —
 * Supabase handles re-issuing tokens, so the visitor stays signed in.
 */
export async function changePassword(input: {
  password: string;
  confirm: string;
}): Promise<ActionResult> {
  const session = await requireAuth();
  if (input.password !== input.confirm) {
    return fail("Passwords do not match.");
  }
  if (input.password.length < 8) {
    return fail("Use at least 8 characters.");
  }
  if (input.password.length > 72) {
    return fail("That password is too long.");
  }
  const { error } = await session.supabase.auth.updateUser({
    password: input.password,
  });
  if (error) return fail(error.message || "Could not update the password.");
  return { ok: true };
}
