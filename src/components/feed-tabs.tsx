"use client";

import Link from "next/link";
import { motion } from "framer-motion";

import { feedHref, type FeedTab } from "@/lib/feed";

const LABELS: Record<FeedTab, string> = {
  foryou: "For you",
  latest: "Latest",
  trending: "Trending",
  nearby: "Nearby",
  saved: "Saved",
  liked: "Liked",
};

type Props = {
  tabs: readonly FeedTab[];
  active: FeedTab;
  /**
   * Which route the tabs navigate within. Defaults to `/home` — the one
   * wall; `/saved` passes its own base for the Saved/Liked shelf.
   */
  basePath?: string;
  /**
   * Query params every tab link must carry (search text, category filter),
   * so switching order never silently drops the current search.
   */
  keep?: { q?: string | undefined; cat?: string | undefined };
};

/**
 * Order switchboard for the wall. Real links, not buttons: each tab is a
 * shareable URL that the server renders on its own. The tabs float
 * freely — no rail, no borders — and the active one sits in a black pill
 * with amber type that slides between tabs on a shared layoutId (the
 * switchboard arm moving to the new position; MotionConfig reduced-motion
 * handles the still fallback).
 */
export function FeedTabs({
  tabs,
  active,
  basePath = "/home",
  keep,
}: Props) {
  const params = keep ?? {};
  return (
    <nav
      aria-label="Feed order"
      className="flex flex-wrap items-center gap-1 max-[768px]:flex-nowrap max-[768px]:overflow-x-auto max-[768px]:pb-1"
    >
      {tabs.map((tab) => {
        const isActive = tab === active;
        return (
          <Link
            key={tab}
            href={feedHref(basePath, tab, params)}
            aria-current={isActive ? "page" : undefined}
            className="relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-wall"
          >
            {isActive ? (
              <motion.span
                layoutId="feed-tab-pill"
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-board"
                transition={{ type: "spring", stiffness: 480, damping: 42 }}
              />
            ) : null}
            <span
              className={`relative z-10 ${
                isActive ? "text-board-ink" : "text-ink-soft transition-colors hover:text-ink"
              }`}
            >
              {LABELS[tab]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
