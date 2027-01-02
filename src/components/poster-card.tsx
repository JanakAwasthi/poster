"use client";

import Image from "next/image";
import Link from "next/link";
import {
  BadgeCheck,
  Bookmark,
  Heart,
  Loader2,
  MessageCircle,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { useState } from "react";
import { toast } from "sonner";

import { loadThreads } from "@/lib/actions/comments";
import { setLike, setSave } from "@/lib/actions/interactions";
import { deletePoster } from "@/lib/actions/posters";
import type { CommentThread } from "@/lib/comments";
import type { FeedItem } from "@/lib/feed";
import {
  compactCount,
  formatDateTime,
  placeLabel,
  relativeTime,
} from "@/lib/format";
import { imageUrl } from "@/lib/image";

import { CategoryIcon } from "./category-icon";
import { CommentsSection } from "./comments-section";
import { ExpandableText } from "./expandable-text";
import { FollowButton } from "./follow-button";

type Props = {
  item: FeedItem;
  /**
   * Position in the wall, used for the paste-up stagger and the slight
   * askew tilt that alternates card to card.
   */
  index?: number;
  /** Own-profile wall: expose Edit/Delete controls under the byline. */
  manage?: boolean;
  /** Called after a confirmed delete so the grid can drop the card. */
  onDeleted?: (id: string) => void;
  /** Signed-in viewer for the byline follow pill; omit to hide it. */
  viewerId?: string | null;
};

/** Askew paste angles, cycled by index; all resolve to 0 on hover. */
const TILTS = ["-0.55deg", "0.45deg", "0deg", "0.3deg"] as const;

/** How far the sheet tips when the pointer reaches a card edge, in degrees. */
const TILT_MAX_X = 5;
const TILT_MAX_Y = 6;

/** Little hearts flung out of the like button, one per direction. */
const BURST_HEARTS = [
  { bx: "-22px", by: "-18px", br: "-30deg" },
  { bx: "-6px", by: "-26px", br: "-12deg" },
  { bx: "10px", by: "-24px", br: "8deg" },
  { bx: "24px", by: "-14px", br: "26deg" },
  { bx: "-16px", by: "-6px", br: "-18deg" },
  { bx: "16px", by: "-4px", br: "14deg" },
] as const;

function actionLabel(error: string): string {
  if (error === "auth") return "Log in to do that";
  if (error === "bad_id") return "That notice is not available";
  return "Could not save your change";
}

/**
 * One notice as a sheet pinned to the wall: the category medallion leads
 * (a house for a room, a briefcase for a job), then the title and body,
 * with the byline demoted below the content. Like/save flip locally first
 * and reconcile with the server afterwards — the counters come back from
 * the database, never from our own arithmetic, because triggers own them.
 */
export function PosterCard({
  item,
  index = 0,
  manage = false,
  onDeleted,
  viewerId,
}: Props) {
  const [liked, setLiked] = useState(item.liked);
  const [saved, setSaved] = useState(item.saved);
  const [likeCount, setLikeCount] = useState(item.like_count);
  const [saveCount, setSaveCount] = useState(item.save_count);
  const [commentCount, setCommentCount] = useState(item.comment_count);
  const [busy, setBusy] = useState<"like" | "save" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [threadOpen, setThreadOpen] = useState(false);
  const [threads, setThreads] = useState<CommentThread[] | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadViewerId, setThreadViewerId] = useState<string | null>(null);

  /* The signature: the sheet tips toward the pointer, spring-damped, the
     way a pasted notice lifts when you run a finger under its edge. */
  const prefersReduced = useReducedMotion();
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotateX = useSpring(tiltX, { stiffness: 170, damping: 20, mass: 0.6 });
  const rotateY = useSpring(tiltY, { stiffness: 170, damping: 20, mass: 0.6 });

  /* Heart burst re-arms each confirmed like; keyed replays the flight. */
  const [burst, setBurst] = useState(0);

  const place = placeLabel([
    item.location_label,
    item.municipality ?? item.city,
  ]);

  const creatorName =
    item.creator?.full_name || item.creator?.username || "Someone";
  // avatar_url is either an external URL (Google sign-in) or a private
  // storage path served through /api/image.
  const avatarSrc = !item.creator?.avatar_url
    ? null
    : item.creator.avatar_url.startsWith("http")
      ? item.creator.avatar_url
      : imageUrl("avatars", item.creator.avatar_url);
  const initial = creatorName.trim().charAt(0).toUpperCase() || "?";

  const category = item.category;
  const categoryColor = category?.color ?? null;

  /** Tip the sheet toward the pointer; touch gets no hover theatrics. */
  function handlePointerMove(event: React.PointerEvent<HTMLElement>) {
    if (prefersReduced || event.pointerType === "touch") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    tiltY.set(-px * TILT_MAX_Y * 2);
    tiltX.set(py * TILT_MAX_X * 2);
  }

  /** Let the sheet fall flat again. */
  function handlePointerLeave() {
    tiltX.set(0);
    tiltY.set(0);
  }

  async function toggleLike() {
    if (busy) return;
    const next = !liked;
    const previous = { liked, count: likeCount };
    setLiked(next);
    setLikeCount((count) => Math.max(0, count + (next ? 1 : -1)));
    setBusy("like");

    const result = await setLike(item.id, next);
    setBusy(null);

    if (!result.ok) {
      setLiked(previous.liked);
      setLikeCount(previous.count);
      toast.error(actionLabel(result.error));
      return;
    }
    setLiked(result.liked);
    setLikeCount(result.likeCount);
    if (result.liked) setBurst((count) => count + 1);
  }

  async function toggleSave() {
    if (busy) return;
    const next = !saved;
    const previous = { saved, count: saveCount };
    setSaved(next);
    setSaveCount((count) => Math.max(0, count + (next ? 1 : -1)));
    setBusy("save");

    const result = await setSave(item.id, next);
    setBusy(null);

    if (!result.ok) {
      setSaved(previous.saved);
      setSaveCount(previous.count);
      toast.error(actionLabel(result.error));
      return;
    }
    setSaved(result.saved);
    setSaveCount(result.saveCount);
  }

  async function share() {
    const url = `${window.location.origin}/poster/${item.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      // A dismissed share sheet throws too; only nag if copying failed.
    }
  }

  /** Two-step delete: the first click arms the confirm, the second removes. */
  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    const result = await deletePoster(item.id);
    setDeleting(false);

    if (!result.ok) {
      setConfirmingDelete(false);
      toast.error(
        result.error === "not_found"
          ? "That notice is no longer on the wall."
          : "Could not delete that notice. Try again.",
      );
      return;
    }
    toast.success("Notice deleted");
    onDeleted?.(item.id);
  }

  /** Expand/collapse the inline thread; fetch its rows once, on first open. */
  async function toggleThread() {
    if (threadOpen) {
      setThreadOpen(false);
      return;
    }
    setThreadOpen(true);
    if (threads) return;

    setThreadLoading(true);
    const result = await loadThreads(item.id);
    setThreadLoading(false);

    if (!result.ok) {
      setThreadOpen(false);
      toast.error("Could not load comments");
      return;
    }
    setThreads(result.threads);
    setThreadViewerId(result.viewerId);
  }

  const signedIn = threadViewerId !== null;

  return (
    <motion.article
      className="notice min-w-0 paste-in rotate-[var(--tilt)] transition-[rotate] duration-300 hover:rotate-0"
      style={{
        animationDelay: `${(index % 12) * 60}ms`,
        ["--tilt" as string]: TILTS[index % TILTS.length],
        transformPerspective: 900,
        rotateX,
        rotateY,
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* The category's colour, ruled across the top of the sheet. */}
      <span
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ backgroundColor: categoryColor ?? "var(--line-strong)" }}
        aria-hidden="true"
      />

      {/* Tape holding the sheet to the board; it peels on hover. */}
      <span className="tape-corner" aria-hidden="true" />

      {/* Medallion: what this notice IS, before who posted it. */}
      <header className="flex items-center gap-3 px-5 pt-5 max-[768px]:px-4 min-[769px]:px-6">
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md border-2 border-ink text-white"
          style={{ backgroundColor: categoryColor ?? "var(--ink-soft)" }}
          aria-hidden="true"
        >
          <CategoryIcon name={category?.icon} className="h-4.5 w-4.5" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[0.95rem] font-semibold uppercase leading-tight tracking-[0.08em] text-ink">
            {category?.name ?? "Notice"}
          </p>
          <p className="mono truncate text-stone">
            {place || creatorName}
          </p>
        </div>

        <time
          className="mono shrink-0 text-stone"
          dateTime={item.created_at}
          title={formatDateTime(item.created_at)}
          suppressHydrationWarning
        >
          {relativeTime(item.created_at)}
        </time>
      </header>

      {/* Content */}
      <div className="px-5 pt-4 max-[768px]:px-4 min-[769px]:px-6">
        <h3 className="font-display text-[1.3rem] leading-snug">
          <Link
            href={`/poster/${item.id}`}
            className="transition-colors hover:text-crimson"
          >
            {item.title}
          </Link>
        </h3>
        <ExpandableText
          text={item.description}
          href={`/poster/${item.id}`}
          className="mt-2.5 text-[0.95rem] leading-relaxed text-ink-soft"
        />
      </div>

      {item.image_path ? (
        <Link
          href={`/poster/${item.id}`}
          className="relative mx-5 mt-4 mb-6 block aspect-[3/2] max-h-[400px] overflow-hidden rounded-[12px] bg-wall max-[768px]:mx-4 min-[769px]:mx-6"
          aria-label={item.title}
        >
          <Image
            src={imageUrl("posters", item.image_path)}
            alt={item.title}
            fill
            sizes="(max-width: 680px) 100vw, 440px"
            priority={index === 0}
            loading={index < 3 ? "eager" : undefined}
            className="object-cover"
          />
          {item.image_paths.length > 1 ? (
            <span
              className="absolute right-0 top-0 bg-board px-2 py-1.5 font-display text-xs uppercase tracking-[0.12em] text-board-ink"
              aria-label={`${item.image_paths.length - 1} more photos`}
            >
              +{item.image_paths.length - 1}
            </span>
          ) : null}
        </Link>
      ) : null}

      {/* Author mini-card: the signature box on a slightly darker ground. */}
      <div className="mx-5 mt-4 flex items-center justify-between gap-3 border border-line bg-wall px-3 py-2.5 max-[768px]:mx-4 min-[769px]:mx-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href={`/profile/${item.creator_id}`}
            className="group flex min-w-0 items-center gap-2"
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full bg-wall text-[0.7rem] font-semibold text-ink-soft">
              {avatarSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
              ) : (
                initial
              )}
            </span>
            <span className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-crimson">
              {creatorName}
            </span>
            {item.creator?.is_verified ? (
              <BadgeCheck className="h-4 w-4 shrink-0 text-moss" aria-label="Verified" />
            ) : null}
          </Link>

          {viewerId !== undefined && viewerId !== item.creator_id ? (
            <FollowButton
              compact
              targetId={item.creator_id}
              initialFollowing={item.is_following}
              signedIn={viewerId !== null}
            />
          ) : null}
        </div>

        <span className="mono flex shrink-0 items-center gap-3 text-stone">
          {likeCount > 0 ? (
            <span className="flex items-center gap-1">
              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
              {compactCount(likeCount)}
            </span>
          ) : null}
          {commentCount > 0 ? (
            <button
              type="button"
              onClick={toggleThread}
              className="flex items-center gap-1 transition-colors hover:text-ink"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {compactCount(commentCount)}
            </button>
          ) : null}
          {saveCount > 0 ? (
            <span className="hidden items-center gap-1 xs:flex">
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              {compactCount(saveCount)}
            </span>
          ) : null}
        </span>
      </div>

      {/* Own-notice controls: edit opens the composer prefilled; delete
          arms a confirm inline so no card disappears by a stray tap. */}
      {manage ? (
        <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 max-[768px]:mx-4 min-[769px]:mx-6">
          <span className="mono text-xs uppercase tracking-[0.12em] text-stone">
            Your notice
          </span>
          <span className="flex items-center gap-2">
            <Link
              href={`/create?edit=${item.id}`}
              className="btn btn-ghost"
              aria-label="Edit this notice"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Edit
            </Link>
            {confirmingDelete ? (
              <>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={deleting}
                  className="btn btn-primary"
                  aria-label="Confirm delete this notice"
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  )}
                  {deleting ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="text-sm font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                >
                  Keep
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="btn btn-ghost text-crimson"
                aria-label="Delete this notice"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                Delete
              </button>
            )}
          </span>
        </div>
      ) : null}

      {/* Action rail: divider-free pills spread across the sheet's foot. */}
      <div className="mx-5 flex items-center justify-between gap-2 border-t border-line py-1.5 max-[768px]:mx-4 max-[768px]:gap-1 min-[769px]:mx-6">
        <RailButton
          label="Like"
          icon={
            <motion.span
              key={liked ? "liked" : "plain"}
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 520, damping: 14 }}
              className="relative grid place-items-center"
            >
              <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} aria-hidden />
              {/* Confirmed like: a handful of hearts thrown off the button. */}
              {burst > 0 ? (
                <span key={burst} aria-hidden="true">
                  {BURST_HEARTS.map((heart) => (
                    <span
                      key={`${heart.bx}${heart.by}`}
                      className="burst-heart text-crimson"
                      style={
                        {
                          "--bx": heart.bx,
                          "--by": heart.by,
                          "--br": heart.br,
                        } as React.CSSProperties
                      }
                    >
                      <Heart className="h-2.5 w-2.5 fill-current" />
                    </span>
                  ))}
                </span>
              ) : null}
            </motion.span>
          }
          active={liked}
          activeClass="text-crimson"
          onClick={toggleLike}
          disabled={busy === "like"}
          ariaPressed={liked}
          ariaLabel={liked ? "Remove like" : "Like this notice"}
        />
        <RailButton
          label="Comment"
          icon={<MessageCircle className="h-4 w-4" aria-hidden />}
          active={threadOpen}
          activeClass="text-ink"
          onClick={toggleThread}
          disabled={threadLoading}
          ariaLabel={threadOpen ? "Hide comments" : "Show comments"}
        />
        <RailButton
          label="Share"
          icon={<Share2 className="h-4 w-4" aria-hidden />}
          onClick={share}
        />
        <RailButton
          label="Save"
          icon={
            <motion.span
              key={saved ? "saved" : "plain"}
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 520, damping: 14 }}
              className="grid place-items-center"
            >
              <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} aria-hidden />
            </motion.span>
          }
          active={saved}
          activeClass="text-moss"
          onClick={toggleSave}
          disabled={busy === "save"}
          ariaPressed={saved}
          ariaLabel={saved ? "Remove from saved" : "Save this notice"}
        />
      </div>

      {/* Inline thread */}
      <AnimatePresence initial={false}>
        {threadOpen ? (
          <motion.div
            key="thread"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-line bg-wall/40"
          >
            <div className="px-5 py-5 max-[768px]:px-4 min-[769px]:px-6">
              {threads === null || threadLoading ? (
                <p className="flex items-center justify-center gap-2 py-4 text-sm text-stone">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Loading comments…
                </p>
              ) : (
                <CommentsSection
                  posterId={item.id}
                  signedIn={signedIn}
                  viewerId={threadViewerId}
                  initialThreads={threads}
                  onCountChange={setCommentCount}
                />
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.article>
  );
}

function RailButton({
  label,
  icon,
  onClick,
  active = false,
  activeClass = "",
  disabled = false,
  ariaPressed,
  ariaLabel,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  activeClass?: string;
  disabled?: boolean;
  ariaPressed?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={ariaPressed}
      aria-label={ariaLabel}
      className={`flex items-center gap-[0.4rem] rounded-lg border-none bg-transparent px-[0.8rem] py-2 text-sm font-medium max-[768px]:gap-1 max-[768px]:whitespace-nowrap max-[768px]:px-2 max-[768px]:text-xs transition-colors duration-200 hover:bg-wall ${
        active ? activeClass : "text-ink-soft hover:text-ink"
      } disabled:opacity-60`}
    >
      {icon}
      <span className="hidden xs:inline">{label}</span>
    </button>
  );
}
