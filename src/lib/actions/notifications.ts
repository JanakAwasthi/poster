"use server";

import { fail, getViewer, isUuid, type ActionResult } from "@/lib/auth";

/**
 * Marking notifications read. RLS scopes every update to the owner, so the
 * worst a hostile caller can do is mark their own rows. Omitting `ids` means
 * "everything unread" (the header's mark-all button).
 */
export async function markNotificationsRead(input?: {
  ids?: string[];
}): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return fail("unauthenticated");

  const now = new Date().toISOString();

  if (input?.ids) {
    const ids = input.ids.filter(isUuid);
    if (ids.length === 0) return fail("invalid");

    const { error } = await viewer.supabase
      .from("notifications")
      .update({ read_at: now })
      .in("id", ids)
      .is("read_at", null);
    if (error) return fail("error");
    return { ok: true };
  }

  const { error } = await viewer.supabase
    .from("notifications")
    .update({ read_at: now })
    .is("read_at", null);
  if (error) return fail("error");
  return { ok: true };
}
