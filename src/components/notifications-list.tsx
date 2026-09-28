"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  AtSign,
  BadgeCheck,
  Bell,
  Bookmark,
  CheckCircle2,
  Clock,
  Heart,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  UserCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { markNotificationsRead } from "@/lib/actions/notifications";
import { relativeTime } from "@/lib/format";

export type NotificationView = {
  id: string;
  type: string;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
  actor: {
    id: string;
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
};

type Props = {
  items: NotificationView[];
  selfId: string;
  /** Drawer host: close the panel after click-through navigation. */
  onNavigate?: () => void;
  /** Sits inside the side panel — tighter empty state padding. */
  compact?: boolean;
};

/** type → icon + sentence. Unknown future types still render a neutral row. */
const COPY: Record<
  string,
  { icon: typeof Heart; text: (actor: string) => string }
> = {
  like: { icon: Heart, text: (a) => `${a} liked your notice` },
  comment: { icon: MessageCircle, text: (a) => `${a} commented on your notice` },
  reply: { icon: MessageCircle, text: (a) => `${a} replied to your comment` },
  save: { icon: Bookmark, text: (a) => `${a} saved your notice` },
  follow: { icon: UserCheck, text: (a) => `${a} started following you` },
  message: { icon: MessageSquare, text: (a) => `${a} sent you a message` },
  poster_approved: {
    icon: CheckCircle2,
    text: () => "Your notice was approved and is live",
  },
  poster_rejected: {
    icon: XCircle,
    text: () => "Your notice was rejected",
  },
  poster_suspended: {
    icon: ShieldAlert,
    text: () => "Your notice was suspended",
  },
  moderation_hidden: {
    icon: ShieldAlert,
    text: () => "A moderator hid your notice",
  },
  moderation_restored: {
    icon: RotateCcw,
    text: () => "Your notice is visible again",
  },
  moderation_removed: {
    icon: ShieldAlert,
    text: () => "A moderator removed your notice",
  },
  expiring_soon: { icon: Clock, text: () => "Your notice expires soon" },
  expired: { icon: Clock, text: () => "Your notice has expired" },
  badge_awarded: { icon: BadgeCheck, text: () => "You earned a badge" },
  report_resolved: {
    icon: CheckCircle2,
    text: () => "Your report has been reviewed",
  },
  application_update: {
    icon: AtSign,
    text: () => "Your community application was updated",
  },
};

function targetFor(item: NotificationView, selfId: string): string | null {
  const poster = (id: string | null) => (id ? `/poster/${id}` : null);
  switch (item.type) {
    case "like":
    case "comment":
    case "reply":
    case "save":
    case "poster_approved":
    case "poster_rejected":
    case "poster_suspended":
    case "moderation_hidden":
    case "moderation_restored":
    case "moderation_removed":
    case "expiring_soon":
    case "expired":
      return poster(item.entity_id);
    case "follow":
      return `/profile/${item.actor?.id ?? selfId}`;
    case "message":
      return "/messages";
    case "application_update":
      return "/applications";
    case "badge_awarded":
      return `/profile/${selfId}`;
    default:
      return null;
  }
}

/**
 * Click-through rows: mark read first (server round-trip), then navigate.
 * Optimistic read state keeps the dot from flickering back on refresh.
 */
export function NotificationsList({
  items,
  selfId,
  onNavigate,
  compact = false,
}: Props) {
  const router = useRouter();
  const [readIds, setReadIds] = useState<Set<string>>(
    () => new Set(items.filter((item) => item.read_at).map((item) => item.id)),
  );
  const [marking, setMarking] = useState(false);

  async function markAll() {
    setMarking(true);
    const result = await markNotificationsRead();
    if (result.ok) {
      setReadIds(new Set(items.map((item) => item.id)));
      router.refresh();
    } else {
      toast.error("Could not mark notifications read");
    }
    setMarking(false);
  }

  async function open(item: NotificationView) {
    const target = targetFor(item, selfId);
    const unread = !readIds.has(item.id) && !item.read_at;
    if (unread) {
      setReadIds((current) => new Set(current).add(item.id));
      await markNotificationsRead({ ids: [item.id] });
    }
    if (target) {
      router.push(target);
      onNavigate?.();
    }
  }

  if (items.length === 0) {
    return (
      <div
        className={`notice mx-auto max-w-md text-center ${compact ? "p-6" : "p-8"}`}
      >
        <Bell className="mx-auto mb-3 h-6 w-6 text-stone" aria-hidden="true" />
        <p className="text-ink-soft">
          Nothing yet — likes, replies and mod decisions land here.
        </p>
      </div>
    );
  }

  const anyUnread = items.some((item) => !readIds.has(item.id));

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={markAll}
          disabled={marking || !anyUnread}
          className="btn btn-ghost !min-h-9 !text-sm"
        >
          {marking ? "Marking…" : "Mark all as read"}
        </button>
      </div>

      {/* The one row style shared with Messages: flush rows in a hairline
          frame; in the drawer (compact) the panel already frames them, so
          the nested border would double up. */}
      <ul
        className={
          compact
            ? "divide-y divide-line"
            : "notice divide-y divide-line overflow-hidden !p-0"
        }
      >
        {items.map((item, index) => {
          const entry = COPY[item.type];
          const Icon = entry?.icon ?? Bell;
          const actor =
            item.actor?.full_name?.trim() ||
            item.actor?.username ||
            "Someone";
          const read = readIds.has(item.id);
          const target = targetFor(item, selfId);

          return (
            <li
              key={item.id}
              className="rise-in"
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <button
                type="button"
                onClick={() => void open(item)}
                className={`group flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-wall/70 ${
                  read ? "" : "bg-marigold/10"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                    read
                      ? "border-line-strong bg-wall text-stone"
                      : "border-crimson/30 bg-crimson/10 text-crimson"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">
                    {entry ? entry.text(actor) : item.type.replace(/_/g, " ")}
                  </span>
                  <span className="mono mt-0.5 block text-xs text-stone">
                    {relativeTime(item.created_at)}
                  </span>
                </span>

                {!read && (
                  <span
                    className="mt-2 h-2 w-2 shrink-0 rounded-full bg-crimson"
                    aria-label="Unread"
                  />
                )}
                {target && (
                  <>
                    <ArrowRight
                      className="mt-1.5 h-4 w-4 shrink-0 text-stone opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                    <span className="sr-only">Open</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
