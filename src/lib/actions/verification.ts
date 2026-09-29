"use server";

import { fail, requireAuth, type ActionResult } from "@/lib/auth";

const NOTE_MIN = 20;
const NOTE_MAX = 1000;

/**
 * Members ask for the verified badge with a written note; staff decide from
 * the moderation desk (see `reviewVerificationRequest`). One open request per
 * member is enforced by the partial unique index in 0013.
 */
export async function requestVerification(note: string): Promise<ActionResult> {
  const session = await requireAuth();

  const trimmed = note.trim();
  if (trimmed.length < NOTE_MIN) return fail("note_too_short");
  if (trimmed.length > NOTE_MAX) return fail("note_too_long");
  if (session.profile?.is_verified) return fail("already_verified");

  const { error } = await session.supabase
    .from("verification_requests")
    .insert({ user_id: session.userId, note: trimmed });

  if (error) {
    if (error.code === "23505") return fail("pending_exists");
    if (error.code === "42501") return fail("forbidden");
    if (error.code === "23503") return fail("not_found");
    return fail("error");
  }

  return { ok: true };
}
