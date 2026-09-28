"use server";

import { fail, getViewer, isUuid, type ActionResult } from "@/lib/auth";
import {
  COMMENT_COLUMNS,
  COMMENT_BODY_MAX,
  COMMENT_PAGE_SIZE,
  attachCommentLikes,
  buildThreads,
  type CommentThread,
  type CommentView,
} from "@/lib/comments";

/**
 * Comment Server Functions: post and soft-delete.
 *
 * Nesting (max two levels) and the rate limit (30 comments / 10 minutes)
 * are enforced by database triggers, so we never re-implement them here —
 * we translate whatever the database replies into a friendly error code.
 */

/**
 * Threads for the inline feed composer. Same two-flat-queries shape as the
 * detail page — an outage yields an empty list, never a broken feed.
 */
export async function loadThreads(
  posterId: string,
): Promise<ActionResult<{ threads: CommentThread[]; viewerId: string | null }>> {
  if (!isUuid(posterId)) return fail("bad_id");
  const viewer = await getViewer();

  const [roots, replies] = await Promise.all([
    viewer.supabase
      .from("comments")
      .select(COMMENT_COLUMNS)
      .eq("poster_id", posterId)
      .is("parent_id", null)
      .order("created_at", { ascending: true })
      .limit(COMMENT_PAGE_SIZE),
    viewer.supabase
      .from("comments")
      .select(COMMENT_COLUMNS)
      .eq("poster_id", posterId)
      .not("parent_id", "is", null)
      .order("created_at", { ascending: true })
      .limit(COMMENT_PAGE_SIZE * 3),
  ]);

  if (roots.error) return { ok: true, threads: [], viewerId: viewer.userId };

  const threads = buildThreads(
    (roots.data ?? []) as unknown as CommentView[],
    (replies.data ?? []) as unknown as CommentView[],
  );
  await attachCommentLikes(viewer.supabase, viewer.userId, threads);
  return { ok: true, threads, viewerId: viewer.userId };
}

export async function addComment(
  posterId: string,
  body: string,
  parentId: string | null = null,
): Promise<ActionResult<{ comment: CommentView }>> {
  const viewer = await getViewer();
  if (!viewer.userId) return fail("auth");
  if (!isUuid(posterId)) return fail("bad_id");
  if (parentId !== null && !isUuid(parentId)) return fail("bad_id");

  const text = typeof body === "string" ? body.trim() : "";
  if (text.length === 0) return fail("empty");
  if (text.length > COMMENT_BODY_MAX) return fail("too_long");

  const { data, error } = await viewer.supabase
    .from("comments")
    .insert({
      poster_id: posterId,
      user_id: viewer.userId,
      parent_id: parentId,
      body: text,
    })
    .select(COMMENT_COLUMNS)
    .maybeSingle();

  if (error) {
    // trg_comment_reparent raises `rate_limited`; everything else (RLS,
    // vanished poster) is a plain failure the client reports generically.
    if (error.message.includes("rate_limited")) return fail("rate_limited");
    return fail("error");
  }
  if (!data) return fail("error");

  const comment = data as unknown as CommentView;
  return { ok: true, comment: { ...comment, liked: false } };
}

/**
 * Soft delete: the row keeps its place (counts stay honest) and the select
 * policy hides `deleted_at` rows from everyone, including the author.
 * The UPDATE runs through the SECURITY DEFINER RPC `soft_delete_comment`,
 * which re-checks ownership with `user_id = auth.uid()` — a direct PATCH
 * is rejected because the select policy's `deleted_at IS NULL` is enforced
 * against the new row by non-bypassing roles.
 */
export async function deleteComment(commentId: string): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return fail("auth");
  if (!isUuid(commentId)) return fail("bad_id");

  const { error } = await viewer.supabase.rpc("soft_delete_comment", {
    p_comment_id: commentId,
  });

  if (error) return fail("error");
  return { ok: true };
}
