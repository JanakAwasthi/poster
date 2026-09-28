import type { Metadata } from "next";

import { loadFeedPage } from "@/lib/actions/feed";
import { PosterGrid } from "@/components/poster-grid";
import { FeedTabs } from "@/components/feed-tabs";
import { requireAuth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Saved",
  description: "The notices you clipped for later.",
};

/** The shelf's two faces: what you clipped, what you hearted. */
const SHELF_TABS = ["saved", "liked"] as const;
type ShelfTab = (typeof SHELF_TABS)[number];

const COPY: Record<
  ShelfTab,
  { title: string; blurb: string; empty: string }
> = {
  saved: {
    title: "Saved notices",
    blurb: "Everything you clipped, newest save first.",
    empty: "Nothing saved yet. Tap the bookmark on any notice to keep it here.",
  },
  liked: {
    title: "Liked notices",
    blurb: "Every notice you gave a heart, newest like first.",
    empty: "Nothing liked yet. Tap the heart on any notice to show it here.",
  },
};

/**
 * The viewer's own shelf. Reuses the feed Server Function with the `saved`
 * and `liked` tabs — same keyset pagination, same cards, different source
 * table.
 */
export default async function SavedPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireAuth();
  const { tab: rawTab } = await searchParams;
  const tab: ShelfTab = rawTab === "liked" ? "liked" : "saved";
  const page = await loadFeedPage({ tab });
  const copy = COPY[tab];

  return (
    <main className="shell py-8">
      <header className="mb-6 max-w-2xl">
        <p className="eyebrow mb-2">{tab === "liked" ? "Your likes" : "Your shelf"}</p>
        <h1 className="font-display text-3xl sm:text-4xl">{copy.title}</h1>
        <p className="mt-2 text-ink-soft">{copy.blurb}</p>
      </header>

      <div className="mb-5">
        <FeedTabs tabs={SHELF_TABS} active={tab} basePath="/saved" />
      </div>

      <PosterGrid
        key={tab}
        tab={tab}
        wide
        initialItems={page.items}
        initialCursor={page.nextCursor}
        emptyMessage={copy.empty}
        emptyAction={{ href: "/home", label: "Browse the wall" }}
        viewerId={session.userId}
      />
    </main>
  );
}
