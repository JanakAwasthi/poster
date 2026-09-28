"use client";

import { Heart, Link2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { addComment, deleteComment } from "@/lib/actions/comments";
import { setCommentLike } from "@/lib/actions/interactions";
import { ReportButton } from "@/components/report-dialog";
import {
  COMMENT_BODY_MAX,
  COMMENT_COLUMNS,
  countComments,
  type CommentThread,
  type CommentView,
} from "@/lib/comments";
import { formatDateTime, relativeTime } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";

type Props = {
  posterId: string;
  signedIn: boolean;
  viewerId: string | null;
  initialThreads: CommentThread[];
  /** Feed cards mirror the live comment count back into their stats row. */
  onCountChange?: (count: number) => void;
};

function postErrorLabel(error: string): string {
  if (error === "auth") return "Log in to comment";
  if (error === "rate_limited")
    return "You're posting quickly — wait a minute and try again";
  if (error === "too_long") return `Keep it under ${COMMENT_BODY_MAX} characters`;
  if (error === "empty") return "Write something first";
  if (error === "bad_id") return "That notice is no longer available";
  return "Could not post your comment";
}

/** Drop a comment (root or reply) from every thread, roots included. */
function withoutComment(current: CommentThread[], id: string): CommentThread[] {
  return current
    .filter((thread) => thread.id !== id)
    .map((thread) => ({
      ...thread,
      replies: thread.replies.filter((reply) => reply.id !== id),
    }));
}

/** Patch one comment's like state (root or reply) inside every thread. */
function withLike(
  current: CommentThread[],
  id: string,
  liked: boolean,
  likeCount: number,
): CommentThread[] {
  return current.map((thread) => {
    if (thread.id === id) return { ...thread, liked, like_count: likeCount };
    if (thread.replies.some((reply) => reply.id === id)) {
      return {
        ...thread,
        replies: thread.replies.map((reply) =>
          reply.id === id ? { ...reply, liked, like_count: likeCount } : reply,
        ),
      };
    }
    return thread;
  });
}

/**
 * Threaded comments (roots + one reply level, matching the database cap).
 * The composer doubles as the reply target: Reply arms it for that root,
 * Cancel disarms it. Deletes are soft server-side; the row simply leaves
 * our state, exactly as it leaves everyone else's select.
 */
export function CommentsSection({
  posterId,
  signedIn,
  viewerId,
  initialThreads,
  onCountChange,
}: Props) {
  const [threads, setThreads] = useState<CommentThread[]>(initialThreads);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);
  const [busy, setBusy] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  // Live comments on this poster's topic (its own channel: postgres bindings
  // freeze at subscribe). INSERTs re-read the row — the author join can't be
  // built from the payload alone. UPDATEs patch body/counts/edited, or drop
  // the row on soft delete (our own deletes already applied optimistically,
  // so both paths dedupe). Every own-echo dedupes by id against the append
  // the action already made.
  useEffect(() => {
    const client = getBrowserClient();
    const channel = client
      .channel(`poster:${posterId}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments", filter: `poster_id=eq.${posterId}` },
        (payload) => {
          const incoming = payload.new as { id: string };
          void (async () => {
            try {
              const { data, error } = await client
                .from("comments")
                .select(COMMENT_COLUMNS)
                .eq("id", incoming.id)
                .maybeSingle();
              if (error || !data) return;
              const comment = data as unknown as CommentView;
              setThreads((current) => {
                const seen = current.some(
                  (thread) =>
                    thread.id === comment.id ||
                    thread.replies.some((reply) => reply.id === comment.id),
                );
                if (seen) return current;
                if (!comment.parent_id) return [...current, { ...comment, replies: [] }];
                return current.map((thread) =>
                  thread.id === comment.parent_id
                    ? { ...thread, replies: [...thread.replies, comment] }
                    : thread,
                );
              });
            } catch {
              // Transient fetch failure: the thread catches up on reload.
            }
          })();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "comments", filter: `poster_id=eq.${posterId}` },
        (payload) => {
          const row = payload.new as {
            id: string;
            body: string;
            edited_at: string | null;
            deleted_at: string | null;
            like_count: number;
            reply_count: number;
          };
          const patch = <T extends CommentView>(comment: T): T => ({
            ...comment,
            body: row.body,
            edited_at: row.edited_at,
            like_count: row.like_count,
            reply_count: row.reply_count,
          });
          setThreads((current) => {
            if (row.deleted_at) return withoutComment(current, row.id);
            return current.map((thread) => {
              if (thread.id === row.id) return patch(thread);
              if (thread.replies.some((reply) => reply.id === row.id)) {
                return {
                  ...thread,
                  replies: thread.replies.map((reply) =>
                    reply.id === row.id ? patch(reply) : reply,
                  ),
                };
              }
              return thread;
            });
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "comments", filter: `poster_id=eq.${posterId}` },
        (payload) => {
          const old = payload.old as { id: string };
          setThreads((current) => withoutComment(current, old.id));
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [posterId]);

  const count = countComments(threads);

  // Tell the parent card whenever the live total moves (own posts, realtime
  // arrivals, deletes). The callback is a setState from the parent — stable.
  useEffect(() => {
    onCountChange?.(count);
  }, [count, onCountChange]);
  const canSubmit = signedIn && draft.trim().length > 0 && !busy;

  function focusComposer() {
    composerRef.current?.focus();
    composerRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    const target = replyTo;
    const result = await addComment(posterId, draft, target?.id ?? null);
    setBusy(false);

    if (!result.ok) {
      toast.error(postErrorLabel(result.error));
      return;
    }

    const posted = result.comment;
    setThreads((current) => {
      if (target) {
        return current.map((thread) =>
          thread.id === target.id
            ? { ...thread, replies: [...thread.replies, posted] }
            : thread,
        );
      }
      return [...current, { ...posted, replies: [] }];
    });
    setDraft("");
    setReplyTo(null);
  }

  async function remove(comment: CommentView, rootId: string | null) {
    const result = await deleteComment(comment.id);
    if (!result.ok) {
      toast.error("Could not delete that comment");
      return;
    }
    setThreads((current) =>
      rootId
        ? current.map((thread) =>
            thread.id === rootId
              ? { ...thread, replies: thread.replies.filter((r) => r.id !== comment.id) }
              : thread,
          )
        : current.filter((thread) => thread.id !== comment.id),
    );
    if (replyTo?.id === comment.id || replyTo?.id === rootId) setReplyTo(null);
  }

  async function toggleLike(comment: CommentView) {
    if (!signedIn) {
      toast.error("Log in to like comments");
      return;
    }
    const next = !comment.liked;
    const previous = comment.like_count;
    // Optimistic: flip the heart and move the count the way the trigger will.
    setThreads((current) =>
      withLike(
        current,
        comment.id,
        next,
        next ? previous + 1 : Math.max(0, previous - 1),
      ),
    );

    const result = await setCommentLike(comment.id, next);
    if (!result.ok) {
      setThreads((current) => withLike(current, comment.id, !next, previous));
      toast.error("Could not update that like");
      return;
    }
    setThreads((current) =>
      withLike(current, comment.id, result.liked, result.likeCount),
    );
  }

  function renderComment(comment: CommentView, rootId: string | null) {
    const mine = viewerId !== null && comment.author?.id === viewerId;
    const name = comment.author?.full_name || comment.author?.username || "Someone";
    const edited =
      comment.edited_at &&
      Math.abs(Date.parse(comment.edited_at) - Date.parse(comment.created_at)) > 60_000;

    return (
      <li key={comment.id} className="flex gap-3">
        <span
          className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-wall text-[0.7rem] font-semibold text-ink-soft"
          aria-hidden
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold text-ink">{name}</span>
            {comment.author?.is_verified ? (
              <span className="text-moss" title="Verified">
                ✓
              </span>
            ) : null}
            <time
              className="mono text-stone"
              dateTime={comment.created_at}
              title={formatDateTime(comment.created_at)}
              suppressHydrationWarning
            >
              {relativeTime(comment.created_at)}
            </time>
            {edited ? <span className="mono text-stone">· edited</span> : null}
          </p>
          <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-ink-soft">
            {comment.body}
          </p>
          <div className="mt-1 flex items-center gap-3 text-xs text-stone">
            {signedIn ? (
              <button
                type="button"
                aria-pressed={comment.liked}
                aria-label={
                  comment.liked ? "Unlike this comment" : "Like this comment"
                }
                className={`inline-flex items-center gap-1 transition-colors ${
                  comment.liked ? "text-crimson" : "hover:text-ink"
                }`}
                onClick={() => void toggleLike(comment)}
              >
                <Heart
                  className="h-3.5 w-3.5"
                  fill={comment.liked ? "currentColor" : "none"}
                  aria-hidden
                />
                {comment.like_count > 0 ? comment.like_count : "Like"}
              </button>
            ) : comment.like_count > 0 ? (
              <span className="inline-flex items-center gap-1">
                <Heart className="h-3.5 w-3.5" aria-hidden />
                {comment.like_count}
              </span>
            ) : null}
            {/* Replies may only hang off a root: the database flattens deeper. */}
            {signedIn && rootId === null ? (
              <button
                type="button"
                className="transition-colors hover:text-ink"
                onClick={() => {
                  setReplyTo(comment);
                  focusComposer();
                }}
              >
                Reply
              </button>
            ) : null}
            {mine ? (
              <button
                type="button"
                className="transition-colors hover:text-crimson"
                onClick={() => void remove(comment, rootId)}
              >
                Delete
              </button>
            ) : signedIn ? (
              <ReportButton
                targetType="comment"
                targetId={comment.id}
                label={name}
              />
            ) : null}
          </div>
        </div>
      </li>
    );
  }

  return (
    <section id="comments" className="scroll-mt-24">
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow">Comments</p>
        <span className="mono text-stone">{count}</span>
      </div>

      {signedIn ? (
        <div className="mt-4">
          {replyTo ? (
            <p className="mb-2 flex items-center gap-2 text-xs text-stone">
              <Link2 className="h-3.5 w-3.5" aria-hidden />
              Replying to{" "}
              <span className="font-semibold text-ink-soft">
                {replyTo.author?.full_name || replyTo.author?.username || "someone"}
              </span>
              <button
                type="button"
                className="underline transition-colors hover:text-ink"
                onClick={() => setReplyTo(null)}
              >
                Cancel
              </button>
            </p>
          ) : null}
          <textarea
            ref={composerRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
            maxLength={COMMENT_BODY_MAX}
            rows={3}
            placeholder={replyTo ? "Write a reply…" : "Add to the conversation…"}
            className="w-full resize-y rounded-md border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-stone focus:border-ink"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="mono text-stone">
              {draft.length > COMMENT_BODY_MAX - 200
                ? `${draft.length}/${COMMENT_BODY_MAX}`
                : ""}
            </span>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!canSubmit}
              className="btn btn-primary !min-h-9 !px-4 !text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Posting…" : replyTo ? "Reply" : "Post comment"}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 rounded-md border border-line bg-wall px-3 py-3 text-sm text-ink-soft">
          <Link href={`/login?next=${encodeURIComponent(`/poster/${posterId}`)}`} className="font-semibold text-crimson underline-offset-2 hover:underline">
            Sign in
          </Link>{" "}
          to join the conversation.
        </p>
      )}

      {threads.length === 0 ? (
        <p className="mt-6 text-sm text-stone">
          No comments yet — start the conversation.
        </p>
      ) : (
        <ul className="mt-6 space-y-6">
          {threads.map((thread) => (
            <li key={thread.id}>
              <ul className="space-y-5">{renderComment(thread, null)}</ul>
              {thread.replies.length > 0 ? (
                <ul className="mt-5 space-y-5 border-l border-line pl-4 sm:ml-9 sm:pl-5">
                  {thread.replies.map((reply) => renderComment(reply, thread.id))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
