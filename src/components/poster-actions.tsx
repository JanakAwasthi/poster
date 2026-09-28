"use client";

import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { logInteraction, setLike, setSave } from "@/lib/actions/interactions";
import { compactCount } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";

type Props = {
  posterId: string;
  title: string;
  liked: boolean;
  saved: boolean;
  likeCount: number;
  saveCount: number;
};

function actionLabel(error: string): string {
  if (error === "auth") return "Log in to do that";
  if (error === "bad_id") return "That notice is not available";
  return "Could not save your change";
}

/**
 * Detail-page action bar. Same optimistic like/save contract as the card —
 * flip locally, reconcile with the server, roll back on failure; counters
 * always come from the database, never our own arithmetic.
 */
export function PosterActions({
  posterId,
  title,
  liked: initialLiked,
  saved: initialSaved,
  likeCount: initialLikeCount,
  saveCount: initialSaveCount,
}: Props) {
  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [saveCount, setSaveCount] = useState(initialSaveCount);
  const [busy, setBusy] = useState<"like" | "save" | null>(null);

  // Live counters: this component owns its own stats topic — a channel's
  // postgres bindings freeze at subscribe(), so it cannot share the
  // comments topic. Any posts UPDATE re-states the stored counters (the
  // server wins over the optimistic guess); view_count bumps resolve to
  // the same value and React bails out of the re-render.
  useEffect(() => {
    const client = getBrowserClient();
    const channel = client
      .channel(`poster:${posterId}:stats`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "posters", filter: `id=eq.${posterId}` },
        (payload) => {
          const row = payload.new as { like_count: number; save_count: number };
          setLikeCount(row.like_count);
          setSaveCount(row.save_count);
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [posterId]);

  async function toggleLike() {
    if (busy) return;
    const next = !liked;
    const previous = { liked, count: likeCount };
    setLiked(next);
    setLikeCount((count) => Math.max(0, count + (next ? 1 : -1)));
    setBusy("like");

    const result = await setLike(posterId, next);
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

    const result = await setSave(posterId, next);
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
    const url = `${window.location.origin}/poster/${posterId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        void logInteraction(posterId, "share");
        return;
      }
      await navigator.clipboard.writeText(url);
      void logInteraction(posterId, "share");
      toast.success("Link copied");
    } catch {
      // A dismissed share sheet throws too; only nag if copying failed.
    }
  }

  const iconBtn =
    "flex h-10 items-center gap-2 border border-line px-3.5 text-sm text-stone transition-colors hover:border-ink hover:text-ink";
  const active = {
    like: liked ? " border-crimson/60 text-crimson" : "",
    save: saved ? " border-moss/60 text-moss" : "",
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={toggleLike}
        aria-pressed={liked}
        aria-label={liked ? "Remove like" : "Like this notice"}
        className={`${iconBtn}${active.like}`}
      >
        <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} aria-hidden />
        <span className="mono">{compactCount(likeCount)}</span>
      </button>

      <Link href="#comments" className={iconBtn} aria-label="Jump to comments">
        <MessageCircle className="h-4 w-4" aria-hidden />
        <span>Comments</span>
      </Link>

      <button
        type="button"
        onClick={toggleSave}
        aria-pressed={saved}
        aria-label={saved ? "Remove from saved" : "Save this notice"}
        className={`${iconBtn}${active.save}`}
      >
        <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} aria-hidden />
        <span className="mono">{compactCount(saveCount)}</span>
      </button>

      <button
        type="button"
        onClick={share}
        aria-label="Share this notice"
        className={`${iconBtn} sm:ml-auto`}
      >
        <Share2 className="h-4 w-4" aria-hidden />
        <span>Share</span>
      </button>
    </div>
  );
}
