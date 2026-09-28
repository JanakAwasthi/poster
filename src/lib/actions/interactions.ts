"use server";

import { getViewer, isUuid } from "@/lib/auth";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Optimistic like/save.
 *
 * The client flips its own state first and calls these; a `ok: false` reply
 * means "roll back and tell the user". Counters are maintained by database
 * triggers, so we only read the fresh value back — never add one locally.
 */

export type ToggleResult =
  | { ok: true; liked: boolean; saved: boolean; likeCount: number; saveCount: number }
  | { ok: false; error: string };

type ToggleTable = "poster_likes" | "saved_posters";

async function toggle(
  table: ToggleTable,
  posterId: string,
  next: boolean,
): Promise<ToggleResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return { ok: false, error: "auth" };
  if (!isUuid(posterId)) return { ok: false, error: "bad_id" };

  const userId = viewer.userId;

  if (next) {
    const { error } = await viewer.supabase.from(table).upsert(
      { user_id: userId, poster_id: posterId },
      { onConflict: "user_id,poster_id", ignoreDuplicates: true },
    );
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await viewer.supabase
      .from(table)
      .delete()
      .eq("user_id", userId)
      .eq("poster_id", posterId);
    if (error) return { ok: false, error: error.message };
  }

  const [likes, saves, poster] = await Promise.all([
    viewer.supabase
      .from("poster_likes")
      .select("poster_id", { count: "exact", head: true })
      .eq("poster_id", posterId),
    viewer.supabase
      .from("saved_posters")
      .select("poster_id", { count: "exact", head: true })
      .eq("poster_id", posterId),
    viewer.supabase
      .from("posters")
      .select("like_count, save_count")
      .eq("id", posterId)
      .maybeSingle(),
  ]);

  const likeCount = likes.count ?? poster.data?.like_count ?? 0;
  const saveCount = saves.count ?? poster.data?.save_count ?? 0;
  const { liked, saved } = await currentViewerState(viewer, posterId);

  return { ok: true, liked, saved, likeCount, saveCount };
}

async function currentViewerState(
  viewer: Awaited<ReturnType<typeof getViewer>>,
  posterId: string,
): Promise<{ liked: boolean; saved: boolean }> {
  if (!viewer.userId) return { liked: false, saved: false };

  const [likes, saves] = await Promise.all([
    viewer.supabase
      .from("poster_likes")
      .select("poster_id", { count: "exact", head: true })
      .eq("poster_id", posterId)
      .eq("user_id", viewer.userId),
    viewer.supabase
      .from("saved_posters")
      .select("poster_id", { count: "exact", head: true })
      .eq("poster_id", posterId)
      .eq("user_id", viewer.userId),
  ]);

  return { liked: (likes.count ?? 0) > 0, saved: (saves.count ?? 0) > 0 };
}

export async function setLike(
  posterId: string,
  next: boolean,
): Promise<ToggleResult> {
  return toggle("poster_likes", posterId, next);
}

export async function setSave(
  posterId: string,
  next: boolean,
): Promise<ToggleResult> {
  return toggle("saved_posters", posterId, next);
}

export type CommentLikeResult =
  | { ok: true; liked: boolean; likeCount: number }
  | { ok: false; error: string };

/**
 * Optimistic comment like. Same shape as setLike: the client flips first,
 * `comments.like_count` is trigger-owned, and both values are read back
 * fresh so a rejected call has honest numbers to roll back to.
 */
export async function setCommentLike(
  commentId: string,
  next: boolean,
): Promise<CommentLikeResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return { ok: false, error: "auth" };
  if (!isUuid(commentId)) return { ok: false, error: "bad_id" };

  const userId = viewer.userId;

  if (next) {
    const { error } = await viewer.supabase.from("comment_likes").upsert(
      { user_id: userId, comment_id: commentId },
      { onConflict: "comment_id,user_id", ignoreDuplicates: true },
    );
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await viewer.supabase
      .from("comment_likes")
      .delete()
      .eq("user_id", userId)
      .eq("comment_id", commentId);
    if (error) return { ok: false, error: error.message };
  }

  const [comment, mine] = await Promise.all([
    viewer.supabase
      .from("comments")
      .select("like_count")
      .eq("id", commentId)
      .maybeSingle(),
    viewer.supabase
      .from("comment_likes")
      .select("comment_id", { count: "exact", head: true })
      .eq("comment_id", commentId)
      .eq("user_id", userId),
  ]);

  return {
    ok: true,
    liked: (mine.count ?? 0) > 0,
    likeCount: comment.data?.like_count ?? 0,
  };
}

export type FollowResult =
  | { ok: true; following: boolean; followerCount: number }
  | { ok: false; error: string };

/**
 * Optimistic follow/unfollow. `profiles.follower_count` has no writer (no
 * trigger maintains it), so the follower total is re-counted from `follows`
 * after every toggle — the row is the source of truth.
 */
export async function setFollow(
  followeeId: string,
  next: boolean,
): Promise<FollowResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return { ok: false, error: "auth" };
  if (!isUuid(followeeId)) return { ok: false, error: "bad_id" };
  if (followeeId === viewer.userId) return { ok: false, error: "self" };

  const userId = viewer.userId;

  if (next) {
    const { error } = await viewer.supabase.from("follows").upsert(
      { follower_id: userId, followee_id: followeeId },
      { onConflict: "follower_id,followee_id", ignoreDuplicates: true },
    );
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await viewer.supabase
      .from("follows")
      .delete()
      .eq("follower_id", userId)
      .eq("followee_id", followeeId);
    if (error) return { ok: false, error: error.message };
  }

  const [followers, mine] = await Promise.all([
    viewer.supabase
      .from("follows")
      .select("followee_id", { count: "exact", head: true })
      .eq("followee_id", followeeId),
    viewer.supabase
      .from("follows")
      .select("followee_id", { count: "exact", head: true })
      .eq("follower_id", userId)
      .eq("followee_id", followeeId),
  ]);

  return {
    ok: true,
    following: (mine.count ?? 0) > 0,
    followerCount: followers.count ?? 0,
  };
}

export type InteractionKind =
  Database["public"]["Enums"]["interaction_kind"];

/**
 * Analytics taps: share, call, whatsapp, contact reveal. Fire-and-forget from
 * the client — the `poster_interactions` row is the creator-analytics source
 * of truth, and share/call/whatsapp also bump the poster counters via the
 * 0009 trigger, so failures are silent but countable in aggregate.
 */
export async function logInteraction(
  posterId: string,
  kind: InteractionKind,
): Promise<{ ok: boolean }> {
  if (!isUuid(posterId)) return { ok: false };
  const viewer = await getViewer();
  const { error } = await viewer.supabase.rpc("record_interaction", {
    p_poster: posterId,
    p_kind: kind,
    p_meta: {},
  });
  return { ok: !error };
}

/**
 * Counts one visit: `record_poster_view` dedupes per viewer per day, so
 * StrictMode double-mounts and refreshes within the same day add nothing.
 * Anon viewers share one daily bucket — the RPC hashes `anon`.
 */
export async function markViewed(posterId: string): Promise<{ ok: boolean }> {
  if (!isUuid(posterId)) return { ok: false };
  const viewer = await getViewer();
  const { error } = await viewer.supabase.rpc("record_poster_view", {
    p_poster: posterId,
  });
  return { ok: !error };
}
