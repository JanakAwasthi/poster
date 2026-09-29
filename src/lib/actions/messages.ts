"use server";

import { z } from "zod";

import { fail, isUuid, requireAuth, type ActionResult } from "@/lib/auth";
import {
  attachReactions,
  MESSAGE_PAGE_SIZE,
  type MessageReaction,
  type MessageReactionRow,
  type MessageRowView,
  type MessageView,
} from "@/lib/messages";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ServerSupabase } from "@/lib/supabase/server";

const messageBody = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(2000, "Messages are capped at 2000 characters.");

const reactionEmoji = z.string().trim().min(1).max(8);

const MESSAGE_COLUMNS =
  "id, conversation_id, sender_id, body, kind, edited_at, deleted_at, created_at";

/**
 * Side-load reactions for a page of messages — one `message_id in (...)`
 * query, grouped onto the messages before they leave the server. Kept
 * sequential (not inside the page's Promise.all) because the ids only exist
 * once the messages have been fetched.
 */
async function loadReactionRows(
  supabase: ServerSupabase,
  messageIds: string[],
): Promise<MessageReactionRow[]> {
  if (messageIds.length === 0) return [];
  const { data } = await supabase
    .from("message_reactions")
    .select("message_id, user_id, emoji")
    .in("message_id", messageIds);
  return (data ?? []) as MessageReactionRow[];
}

/**
 * Find (or create) the 1:1 conversation with another member — optionally
 * anchored to the poster they are asking about. All the hard rules (blocks,
 * "no DMs from strangers", pair ordering) live in the SECURITY DEFINER
 * `get_or_create_conversation` RPC; we just translate its errors.
 */
export async function openConversation(
  otherId: string,
  posterId?: string | null,
): Promise<ActionResult<{ conversationId: string }>> {
  const session = await requireAuth();
  if (!isUuid(otherId)) return fail("bad_id");
  if (posterId != null && !isUuid(posterId)) return fail("bad_id");

  const { data, error } = await session.supabase.rpc("get_or_create_conversation", {
    p_other: otherId,
    p_poster_id: posterId ?? null,
  });

  if (error) {
    const message = error.message ?? "";
    if (message.includes("blocked")) return fail("blocked");
    if (message.includes("messages_disabled")) return fail("messages_disabled");
    if (message.includes("cannot_message_self")) return fail("self");
    if (message.includes("user_not_found")) return fail("not_found");
    return fail("error");
  }

  return { ok: true, conversationId: data as string };
}

/**
 * Send one message. The insert trigger enforces the 60/minute rate limit and
 * bumps the recipient's unread counter; we return the stored row so the
 * client can append it without waiting for a realtime echo.
 */
export async function sendMessage(
  conversationId: string,
  body: string,
): Promise<ActionResult<{ message: MessageView }>> {
  const session = await requireAuth();
  if (!isUuid(conversationId)) return fail("bad_id");

  const parsed = messageBody.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid");
  }

  const { data, error } = await session.supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: session.userId,
      body: parsed.data,
    })
    .select(MESSAGE_COLUMNS)
    .single();

  if (error) {
    const message = error.message ?? "";
    if (message.includes("rate_limited")) return fail("rate_limited");
    if (error.code === "42501") return fail("forbidden");
    if (error.code === "23503") return fail("bad_id");
    return fail("error");
  }

  const message = { ...(data as MessageRowView), reactions: [] };
  return { ok: true, message };
}

/**
 * Delete one of your own messages — a soft delete: `deleted_at` is stamped
 * so both sides see the tombstone while the row (and its thread position)
 * stays put. RLS only lets the sender update the row, and the
 * `deleted_at is null` guard turns a double click into `not_found`.
 */
export async function deleteMessage(
  messageId: string,
): Promise<ActionResult<{ message: MessageView }>> {
  const session = await requireAuth();
  if (!isUuid(messageId)) return fail("bad_id");

  const { data, error } = await session.supabase
    .from("messages")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", messageId)
    .eq("sender_id", session.userId)
    .is("deleted_at", null)
    .select(MESSAGE_COLUMNS)
    .single();

  if (error) {
    if (error.code === "42501") return fail("forbidden");
    if (error.code === "PGRST116") return fail("not_found");
    return fail("error");
  }

  const message = { ...(data as MessageRowView), reactions: [] };
  return { ok: true, message };
}

export async function deleteConversation(
  conversationId: string,
): Promise<ActionResult> {
  const session = await requireAuth();
  if (!isUuid(conversationId)) return fail("bad_id");

  const { data: conversation } = await session.supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .or(`user_a.eq.${session.userId},user_b.eq.${session.userId}`)
    .maybeSingle();

  if (!conversation) return fail("not_found");

  const { error } = await createAdminClient()
    .from("conversations")
    .delete()
    .eq("id", conversationId);

  if (error) return fail("error");
  return { ok: true };
}

/**
 * Tail of a conversation missed while the socket was down. Keyset on
 * `created_at > after` (strict) so a reconnecting client can catch up
 * without re-reading what it already holds; ascending, append-ready.
 */
export async function loadMessagesSince(
  conversationId: string,
  after: string,
): Promise<ActionResult<{ messages: MessageView[] }>> {
  const session = await requireAuth();
  if (!isUuid(conversationId)) return fail("bad_id");
  if (Number.isNaN(Date.parse(after))) return fail("bad_cursor");

  const { data, error } = await session.supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", conversationId)
    .gt("created_at", after)
    .order("created_at", { ascending: true })
    .limit(MESSAGE_PAGE_SIZE);

  if (error) return fail("error");

  const rows = (data ?? []) as MessageRowView[];
  const reactionRows = await loadReactionRows(
    session.supabase,
    rows.map((row) => row.id),
  );
  return { ok: true, messages: attachReactions(rows, reactionRows) };
}

/**
 * Older page of a conversation, newest-first on the wire — the client
 * reverses nothing: we return ascending rows so they can be prepended
 * directly. Keyset on `created_at < before` (strict), no overlap with what
 * the page already holds.
 */
export async function loadOlderMessages(
  conversationId: string,
  before: string,
): Promise<ActionResult<{ messages: MessageView[] }>> {
  const session = await requireAuth();
  if (!isUuid(conversationId)) return fail("bad_id");
  if (Number.isNaN(Date.parse(before))) return fail("bad_cursor");

  const { data, error } = await session.supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", conversationId)
    .lt("created_at", before)
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);

  if (error) return fail("error");

  const rows = (data ?? []) as MessageRowView[];
  rows.reverse();
  const reactionRows = await loadReactionRows(
    session.supabase,
    rows.map((row) => row.id),
  );
  return { ok: true, messages: attachReactions(rows, reactionRows) };
}

/**
 * Toggle one emoji reaction on one message. The insert/delete runs under the
 * `message_reactions` RLS policies (participant of the thread, own row only),
 * then we read the whole emoji group back so the client renders the server's
 * count and participants — not just the local guess.
 */
export async function toggleMessageReaction(
  messageId: string,
  emoji: string,
  next: boolean,
): Promise<ActionResult<{ reaction: MessageReaction }>> {
  const session = await requireAuth();
  if (!isUuid(messageId)) return fail("bad_id");

  const parsed = reactionEmoji.safeParse(emoji);
  if (!parsed.success) return fail("invalid");

  if (next) {
    const { error } = await session.supabase.from("message_reactions").insert({
      message_id: messageId,
      user_id: session.userId,
      emoji: parsed.data,
    });
    // 23505 = a double-click raced its own insert; the read-back settles it.
    if (error && error.code !== "23505") {
      if (error.code === "42501") return fail("forbidden");
      if (error.code === "23503") return fail("bad_id");
      return fail("error");
    }
  } else {
    const { error } = await session.supabase
      .from("message_reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", session.userId)
      .eq("emoji", parsed.data);
    if (error) {
      if (error.code === "42501") return fail("forbidden");
      return fail("error");
    }
  }

  const { data, error } = await session.supabase
    .from("message_reactions")
    .select("user_id")
    .eq("message_id", messageId)
    .eq("emoji", parsed.data);
  if (error) return fail("error");

  const userIds = (data ?? []).map((row) => row.user_id);
  return {
    ok: true,
    reaction: { emoji: parsed.data, count: userIds.length, userIds },
  };
}
