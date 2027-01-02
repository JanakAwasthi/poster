"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Check, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { setFollow } from "@/lib/actions/interactions";

type Props = {
  targetId: string;
  initialFollowing: boolean;
  /** Auth state of the current viewer — signed-out visitors get a login link. */
  signedIn: boolean;
  /** Inline byline pill for feed rows/cards instead of the header button. */
  compact?: boolean;
};

const compactIdle =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-ink/35 px-2 mono text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-ink-soft transition-colors hover:border-amber hover:bg-amber hover:text-on-accent disabled:opacity-60";
const compactOn =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-line bg-wall px-2 mono text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-stone transition-colors hover:border-ink hover:text-ink disabled:opacity-60";

/**
 * Follow toggle for a profile header (full button) or a feed byline
 * (compact pill). The state flips optimistically and rolls back on a failed
 * Server Function, mirroring PosterCard's like/save.
 */
export function FollowButton({
  targetId,
  initialFollowing,
  signedIn,
  compact = false,
}: Props) {
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return (
      <Link
        href="/login"
        className={compact ? compactIdle : "btn btn-ghost"}
        aria-label="Log in to follow"
      >
        <UserPlus aria-hidden className={compact ? "h-3 w-3" : "h-4 w-4"} />
        Follow
      </Link>
    );
  }

  async function toggle() {
    if (busy) return;
    const next = !following;
    const previous = following;
    setFollowing(next);
    setBusy(true);
    try {
      const result = await setFollow(targetId, next);
      if (!result.ok) {
        setFollowing(previous);
        toast.error(result.error === "auth" ? "Log in to follow" : "Could not update follow");
        return;
      }
      setFollowing(result.following);
    } catch {
      setFollowing(previous);
      toast.error("Could not update follow");
    } finally {
      setBusy(false);
    }
  }

  const className = compact
    ? following
      ? compactOn
      : compactIdle
    : following
      ? "btn btn-ghost"
      : "btn btn-primary";

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={following}
      className={className}
    >
      {busy ? (
        <Loader2
          aria-hidden
          className={compact ? "h-3 w-3 animate-spin" : "h-4 w-4 animate-spin"}
        />
      ) : (
        <motion.span
          key={following ? "on" : "off"}
          initial={{ scale: 0.5 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 14 }}
          className="grid place-items-center"
        >
          {following ? (
            <Check aria-hidden className={compact ? "h-3 w-3" : "h-4 w-4"} />
          ) : (
            <UserPlus aria-hidden className={compact ? "h-3 w-3" : "h-4 w-4"} />
          )}
        </motion.span>
      )}
      {following ? "Following" : "Follow"}
    </button>
  );
}
