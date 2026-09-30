import { NextResponse } from "next/server";

import { isUuid } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRouteSession } from "@/lib/supabase/request";

export const dynamic = "force-dynamic";

/**
 * Mobile twin of the `deleteConversation` Server Function: membership is
 * proven through the caller's own RLS-scoped client (same `.or(user_a, user_b)`
 * check as the web action), then the hard delete runs with the admin client —
 * the two-conversation table only exists to keep history, so leaving means
 * dropping the row. Status codes: 401 no session, 400 bad id, 404 not a
 * participant, 500 delete failed, 200 ok.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getRouteSession(_req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "bad_id" }, { status: 400 });
  }

  const { data: conversation } = await session.supabase
    .from("conversations")
    .select("id")
    .eq("id", id)
    .or(`user_a.eq.${session.user.id},user_b.eq.${session.user.id}`)
    .maybeSingle();

  if (!conversation) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const { error } = await createAdminClient()
    .from("conversations")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
