"use client";

import Image from "next/image";
import Link from "next/link";
import {
  BadgeCheck,
  Bookmark,
  Heart,
  MessageCircle,
  Share2,
} from "lucide-react";
import { motion } from "framer-motion";
import { useState } from "react";
import { toast } from "sonner";

import { setLike, setSave } from "@/lib/actions/interactions";
import type { FeedItem } from "@/lib/feed";
import {
  compactCount,
  placeLabel,
  relativeTime,
} from "@/lib/format";
import { imageUrl } from "@/lib/image";

import { CategoryIcon } from "./category-icon";
import { ExpandableText } from "./expandable-text";
import { FollowButton } from "./follow-button";

type Props = {
  item: FeedItem;
  /** Position in the list — stagger for the paste-up animation. */
  index?: number;
  /** Signed-in viewer for the byline follow pill; omit to hide it. */
  viewerId?: string | null;
};

function actionLabel(error: string): string {
  if (error === "auth") return "Log in to do that";
  if (error === "bad_id") return "That notice is not available";
  return "Could not save your change";
}

/**
 * One notice as a sheet in the list feed. The photo sits as a tidy,
 * capped 600px banner at its natural aspect — the same treatment the
 * detail page gives it; the title, byline and action rail fill the rest.
 * Like/save flip locally first and reconcile with the server, exactly
 * like PosterCard.
 */
export function PosterRow({ item, index = 0, viewerId }: Props) {
  const [liked, setLiked] = useState(item.liked);
  const [saved, setSaved] = useState(item.saved);
  const [likeCount, setLikeCount] = useState(item.like_count);
  const [saveCount, setSaveCount] = useState(item.save_count);
  const [busy, setBusy] = useState<"like" | "save" | null>(null);

  const place = placeLabel([item.location_label, item.municipality ?? item.city]);
  const creatorName = item.creator?.full_name || item.creator?.username || "Someone";
  const avatarSrc = !item.creator?.avatar_url
    ? null
    : item.creator.avatar_url.startsWith("http")
      ? item.creator.avatar_url
      : imageUrl("avatars", item.creator.avatar_url);
  const initial = creatorName.trim().charAt(0).toUpperCase() || "?";
  const categoryColor = item.category?.color ?? null;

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

  return (
    <article
      className="notice paste-in group/row overflow-hidden rounded-[16px] border-none shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)] transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1),0_4px_6px_-1px_rgba(0,0,0,0.1)]"
      style={{ animationDelay: `${(index % 10) * 50}ms` }}
    >
      {/* The category's colour, ruled across the top of the sheet — z-[1]
          so it rides over the photo frame but stays under the tape. */}
      <span
        className="absolute inset-x-0 top-0 z-[1] h-[3px]"
        style={{ backgroundColor: categoryColor ?? "var(--line-strong)" }}
        aria-hidden="true"
      />

      {/* Boarding-pass stub taped at the sheet's corner. */}
      <span className="tape-corner" aria-hidden="true" />

      <div className="p-6 max-[768px]:p-4">
        {/* Top row: category leads, the timestamp rides the right edge. */}
        <div className="flex items-center gap-2">
          <span
            className="grid h-5 w-5 shrink-0 place-items-center rounded border border-ink text-white"
            style={{ backgroundColor: categoryColor ?? "var(--ink-soft)" }}
            aria-hidden="true"
          >
            <CategoryIcon name={item.category?.icon} className="h-3 w-3" />
          </span>
          <span className="mono min-w-0 truncate text-xs uppercase tracking-[0.1em] text-stone">
            {`${item.category?.name ?? "Notice"}${place ? ` · ${place}` : ""}`}
          </span>
          <time
            className="mono ml-auto shrink-0 text-xs text-stone"
            dateTime={item.created_at}
            suppressHydrationWarning
          >
            {relativeTime(item.created_at)}
          </time>
        </div>

        <h3 className="mt-2 font-display text-xl font-semibold leading-snug">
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
          className="mt-2 text-sm leading-relaxed text-ink-soft"
        />

        {/* The photo as a uniform 16/10 cover frame: every row keeps the
            same rhythm regardless of the upload's orientation, instead of
            a tall portrait image swallowing the whole sheet. */}
        {item.image_path ? (
          <Link
            href={`/poster/${item.id}`}
            className="relative mt-4 mb-4 block aspect-[16/10] w-full overflow-hidden rounded-[12px] border border-line bg-wall"
            aria-label={item.title}
            tabIndex={-1}
          >
            <Image
              src={imageUrl("posters", item.image_path)}
              alt=""
              width={item.image_width ?? 1200}
              height={item.image_height ?? 800}
              priority={index === 0}
              loading={index < 4 ? "eager" : undefined}
              sizes="(max-width: 768px) 100vw, 800px"
              className="h-full w-full object-cover"
            />
            {item.image_paths.length > 1 ? (
              <span
                className="absolute bottom-0 right-0 rounded-tl-md bg-board px-2 py-1.5 font-display text-xs uppercase tracking-[0.12em] text-board-ink"
                aria-label={`${item.image_paths.length - 1} more photos`}
              >
                +{item.image_paths.length - 1}
              </span>
            ) : null}
          </Link>
        ) : null}

        {/* Author mini-card: sized to its content (not full width) and
            borderless — it rests directly on the card's own surface. */}
        <div className="mt-4 inline-flex w-fit items-center gap-2">
          <Link
            href={`/profile/${item.creator_id}`}
            className="group flex min-w-0 items-center gap-2"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-wall text-xs font-semibold text-ink-soft">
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
      </div>

      {/* Action rail: no divider — the content's own bottom padding plus
          this top padding replace it, so the pills float on the foot. */}
      <div className="flex items-center justify-between gap-2 px-6 pb-3 pt-4 max-[768px]:gap-1 max-[768px]:px-4 max-[768px]:pt-3">
        <button
          type="button"
          onClick={toggleLike}
          disabled={busy === "like"}
          aria-pressed={liked}
          aria-label={liked ? "Remove like" : "Like this notice"}
          className={`flex items-center gap-[0.4rem] rounded-lg border-none bg-transparent px-[0.8rem] py-2 text-sm font-medium max-[768px]:gap-1 max-[768px]:whitespace-nowrap max-[768px]:px-2 max-[768px]:text-xs transition-colors duration-200 hover:bg-wall disabled:opacity-60 ${
            liked ? "text-crimson" : "text-ink-soft hover:text-ink"
          }`}
        >
          <motion.span
            key={liked ? "liked" : "plain"}
            initial={{ scale: 0.5 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 14 }}
            className="grid place-items-center"
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} aria-hidden />
          </motion.span>
          <span className="hidden xs:inline">
            {likeCount > 0 ? compactCount(likeCount) : "Like"}
          </span>
        </button>

        <Link
          href={`/poster/${item.id}`}
          className="flex items-center gap-[0.4rem] rounded-lg border-none bg-transparent px-[0.8rem] py-2 text-sm font-medium max-[768px]:gap-1 max-[768px]:whitespace-nowrap max-[768px]:px-2 max-[768px]:text-xs text-ink-soft transition-colors duration-200 hover:bg-wall hover:text-ink"
          aria-label="Open comments"
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          <span className="hidden xs:inline">
            {item.comment_count > 0 ? compactCount(item.comment_count) : "Comment"}
          </span>
        </Link>

        <button
          type="button"
          onClick={share}
          aria-label="Share this notice"
          className="flex items-center gap-[0.4rem] rounded-lg border-none bg-transparent px-[0.8rem] py-2 text-sm font-medium max-[768px]:gap-1 max-[768px]:whitespace-nowrap max-[768px]:px-2 max-[768px]:text-xs text-ink-soft transition-colors duration-200 hover:bg-wall hover:text-ink"
        >
          <Share2 className="h-4 w-4" aria-hidden />
          <span className="hidden xs:inline">Share</span>
        </button>

        <button
          type="button"
          onClick={toggleSave}
          disabled={busy === "save"}
          aria-pressed={saved}
          aria-label={saved ? "Remove from saved" : "Save this notice"}
          className={`flex items-center gap-[0.4rem] rounded-lg border-none bg-transparent px-[0.8rem] py-2 text-sm font-medium max-[768px]:gap-1 max-[768px]:whitespace-nowrap max-[768px]:px-2 max-[768px]:text-xs transition-colors duration-200 hover:bg-wall disabled:opacity-60 ${
            saved ? "text-moss" : "text-ink-soft hover:text-ink"
          }`}
        >
          <motion.span
            key={saved ? "saved" : "plain"}
            initial={{ scale: 0.5 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 14 }}
            className="grid place-items-center"
          >
            <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} aria-hidden />
          </motion.span>
          <span className="hidden xs:inline">
            {saveCount > 0 ? compactCount(saveCount) : "Save"}
          </span>
        </button>
      </div>
    </article>
  );
}
