"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { loadCreatorFeedPage, loadFeedPage } from "@/lib/actions/feed";
import type { FeedItem, FeedTab } from "@/lib/feed";
import { getBrowserClient } from "@/lib/supabase/client";

import { PosterCard } from "./poster-card";
import { PosterRow } from "./poster-row";

type Props = {
  tab: FeedTab;
  initialItems: FeedItem[];
  initialCursor: string | null;
  /**
   * Shelf identity for back-navigation memory: when the reader leaves a
   * scrolled wall, the whole shelf (items, cursor, offset) is stashed
   * under this key; returning rebuilds it and puts them back exactly
   * where they clicked. Absent — profile walls and one-shot shelves —
   * the wall behaves as before.
   */
  restoreKey?: string;
  /** Device fix for the `nearby` tab; absent until the browser resolves it. */
  lat?: number;
  lng?: number;
  /** Empty-state copy — routes outside the main wall speak for themselves. */
  emptyMessage?: string;
  /** Optional call-to-action rendered under an empty state. */
  emptyAction?: { href: string; label: string };
  /**
   * Profile wall: page from one creator instead of a feed tab, and scope
   * live updates to that creator's posts.
   */
  creatorId?: string;
  /** Explore search text — carried through every page fetch. */
  q?: string;
  /** Explore category slug filter — carried through every page fetch. */
  cat?: string;
  /** Two-column wall on wide screens (explore/home); single column elsewhere. */
  wide?: boolean;
  /**
   * `grid` (default) lays cards out in even columns; `wall` is a masonry
   * pinboard — CSS columns of uneven sheets, so explore reads like a real
   * corkboard instead of an endless uniform feed; `list` stacks compact
   * horizontal rows — the Home feed reads like a departures board.
   */
  layout?: "grid" | "wall" | "list";
  /** Own-profile wall: each card gets Edit/Delete controls. */
  manage?: boolean;
  /**
   * The signed-in viewer, when the page wants byline follow controls.
   * `null` is a signed-out reader (who still gets the login link);
   * leave it off entirely to hide follow controls on that wall.
   */
  viewerId?: string | null;
};

type Coords = { lat: number; lng: number };

function merge(previous: FeedItem[], incoming: FeedItem[]): FeedItem[] {
  const seen = new Set(previous.map((item) => item.id));
  return [...previous, ...incoming.filter((item) => !seen.has(item.id))];
}

function SkeletonCard() {
  return (
    <div className="notice animate-pulse p-6">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-md bg-wall" />
        <div className="flex-1">
          <div className="mb-2 h-4 w-32 rounded bg-wall" />
          <div className="h-3 w-48 rounded bg-wall" />
        </div>
      </div>
      <div className="mt-4 h-6 w-3/4 rounded bg-wall" />
      <div className="mt-3 h-4 w-full rounded bg-wall" />
      <div className="mb-5 mt-2 h-4 w-2/3 rounded bg-wall" />
      <div className="h-10 w-full rounded bg-wall" />
    </div>
  );
}

function Notice({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="notice mx-auto max-w-md p-8 text-center">
      <p className="eyebrow mb-2">The wall</p>
      <p className="text-ink-soft">{children}</p>
      {action && (
        <Link href={action.href} className="btn btn-primary mt-5 inline-flex">
          {action.label}
        </Link>
      )}
    </div>
  );
}

/**
 * Infinite wall. The first page arrives from the Server Component that owns
 * the URL; every page after that is a Server Function POST, triggered by an
 * IntersectionObserver sentinel.
 *
 * `nearby` is the exception: the server cannot know the device fix, so the
 * client fetches the first page itself once the browser answers.
 */
export function PosterGrid({
  tab,
  initialItems,
  initialCursor,
  restoreKey,
  lat,
  lng,
  emptyMessage,
  emptyAction,
  creatorId,
  q,
  cat,
  wide = false,
  layout = "grid",
  manage = false,
  viewerId,
}: Props) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(
    typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null,
  );
  const [geo, setGeo] = useState<"idle" | "unavailable">("idle");

  /** Card confirmed a delete — drop it from the wall without a refetch. */
  function removeItem(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  /** The shelf as it stands — read back when the reader walks away. */
  const latest = useRef({ items, cursor });
  useEffect(() => {
    latest.current = { items, cursor };
  });

  const snapshotKey = restoreKey ? `poster:feed:${restoreKey}` : null;

  // Returning to a saved shelf: rebuild whatever the reader had paged
  // through, then walk the scroll back once the document is tall
  // enough — retries cover the commit and any late aspect-ratio boxes.
  useEffect(() => {
    if (!snapshotKey) return;
    let cancelled = false;
    let timer: number | undefined;
    let tries = 0;

    let saved: { items: FeedItem[]; cursor: string | null; y: number } | null =
      null;
    try {
      const raw = sessionStorage.getItem(snapshotKey);
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }

    if (
      saved &&
      saved.y > 1 &&
      Array.isArray(saved.items) &&
      saved.items.length > 0
    ) {
      const target = saved.y;
      const shelf = saved.items;
      const shelfCursor = saved.cursor ?? null;
      // Deferred like the nearby refresh: setState straight in an
      // effect body is banned — this lands after the commit instead.
      queueMicrotask(() => {
        if (cancelled) return;
        setItems(shelf);
        setCursor(shelfCursor);
        const settle = () => {
          if (cancelled) return;
          tries += 1;
          const room =
            document.documentElement.scrollHeight - window.innerHeight;
          if (room >= target - 1 || tries > 60) {
            window.scrollTo(0, target);
            return;
          }
          timer = window.setTimeout(settle, 50);
        };
        timer = window.setTimeout(settle, 0);
      });
    }

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [snapshotKey]);

  // Leaving the wall: stash the whole shelf under its key. Only a
  // real, scrolled-away position is worth keeping — fresh visits (and
  // StrictMode's simulated unmount) leave nothing behind.
  useEffect(() => {
    if (!snapshotKey) return;
    return () => {
      const y = window.scrollY;
      const shelf = latest.current;
      if (y <= 1 || shelf.items.length === 0) return;
      try {
        sessionStorage.setItem(
          snapshotKey,
          JSON.stringify({ items: shelf.items, cursor: shelf.cursor, y }),
        );
      } catch {
        // Storage blocked or full — the wall simply starts from the top.
      }
    };
  }, [snapshotKey]);

  // Leaving from a click: stash the shelf right away. By the time the
  // unmount cleanup above runs, Next has already reset the window to the
  // top — `window.scrollY` there is always 0, so the guard would skip.
  // Capture phase fires before the router's own click handling, while the
  // wall is still scrolled where the reader left it.
  useEffect(() => {
    if (!snapshotKey) return;
    const stashNow = () => {
      const shelf = latest.current;
      if (shelf.items.length === 0) return;
      try {
        sessionStorage.setItem(
          snapshotKey,
          JSON.stringify({
            items: shelf.items,
            cursor: shelf.cursor,
            y: window.scrollY,
          }),
        );
      } catch {
        // Storage blocked or full — the wall simply starts from the top.
      }
    };
    document.addEventListener("click", stashNow, true);
    return () => document.removeEventListener("click", stashNow, true);
  }, [snapshotKey]);

  const sentinel = useRef<HTMLDivElement | null>(null);
  const inflight = useRef(false);
  const nearbyRefreshed = useRef(false);

  /** Derived, not stored: "locating" is simply "asked, no answer yet". */
  const locating = tab === "nearby" && !coords && geo === "idle";

  async function request(cursorToUse: string | null, mode: "append" | "replace") {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    setFailed(false);

    try {
      const page = creatorId
        ? await loadCreatorFeedPage(creatorId, cursorToUse)
        : await loadFeedPage({
            tab,
            cursor: cursorToUse ?? undefined,
            lat: coords?.lat,
            lng: coords?.lng,
            q,
            cat,
          });
      setItems((previous) =>
        mode === "replace" ? page.items : merge(previous, page.items),
      );
      setCursor(page.nextCursor);
    } catch {
      setFailed(true);
      toast.error("Could not load more notices");
    } finally {
      inflight.current = false;
      setLoading(false);
    }
  }

  // Ask the browser for a fix once, and only for the nearby tab.
  useEffect(() => {
    if (tab !== "nearby" || coords || geo !== "idle") return;
    const geolocation =
      typeof navigator !== "undefined" ? navigator.geolocation : undefined;
    if (!geolocation) {
      // Deferred: setState directly inside an effect body is banned (it
      // cascades renders) — this flips the flag right after mount instead.
      queueMicrotask(() => setGeo("unavailable"));
      return;
    }
    geolocation.getCurrentPosition(
      (position) =>
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }),
      () => setGeo("unavailable"),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }, [tab, coords, geo]);

  // The server render of `nearby` has no fix, so it is empty. Replace it as
  // soon as one arrives — exactly once, even when the area truly is empty.
  useEffect(() => {
    if (tab !== "nearby" || !coords || nearbyRefreshed.current) return;
    nearbyRefreshed.current = true;
    void request(null, "replace");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, coords]);

  // Live wall: this component owns the `feed` topic (bindings freeze at
  // subscribe). A fresh INSERT refetches the first page — the server decides
  // what this tab and its filters allow, we never recompute criteria here.
  // Prepending never touches `cursor`, so the sentinel keeps paging from
  // where the reader was. Re-SUBSCRIBED (a reconnect) repeats the same fetch
  // to catch anything missed while the socket was down. UPDATEs re-state
  // counters on cards already on the wall, or take a card down when it
  // leaves the wall (status/visibility).
  useEffect(() => {
    const client = getBrowserClient();
    let joined = false;

    async function prependFirstPage() {
      try {
        const page = creatorId
          ? await loadCreatorFeedPage(creatorId)
          : await loadFeedPage({
              tab,
              lat: coords?.lat,
              lng: coords?.lng,
              q,
              cat,
            });
        setItems((current) => {
          const seen = new Set(current.map((item) => item.id));
          const fresh = page.items.filter((item) => !seen.has(item.id));
          return fresh.length ? [...fresh, ...current] : current;
        });
      } catch {
        // The wall keeps showing what it has; the next event retries.
      }
    }

    // On a profile wall, scope INSERTs to that creator so other people's
    // posts do not trigger refetches of this page.
    const insertFilter = creatorId
      ? `status=eq.active,creator_id=eq.${creatorId}`
      : "status=eq.active";

    const channel = client
      .channel(creatorId ? `feed:${creatorId}` : "feed", {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "posters", filter: insertFilter },
        () => {
          void prependFirstPage();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "posters" },
        (payload) => {
          const row = payload.new as {
            id: string;
            status: string;
            visibility: string;
            like_count: number;
            comment_count: number;
            save_count: number;
            view_count: number;
          };
          // Feed walls drop a card the moment it leaves `active+public`.
          // A profile wall keeps it: RLS decided what this viewer may see
          // (the owner's own drafts belong here), and we cannot re-check
          // that rule client-side — a refresh re-evaluates it.
          const stillWall =
            creatorId !== undefined ||
            (row.status === "active" && row.visibility === "public");
          setItems((current) => {
            const index = current.findIndex((item) => item.id === row.id);
            if (index < 0) return current;
            if (!stillWall) return current.filter((item) => item.id !== row.id);
            const item = current[index];
            if (
              item.like_count === row.like_count &&
              item.comment_count === row.comment_count &&
              item.save_count === row.save_count &&
              item.view_count === row.view_count
            ) {
              return current;
            }
            const next = [...current];
            next[index] = {
              ...item,
              like_count: row.like_count,
              comment_count: row.comment_count,
              save_count: row.save_count,
              view_count: row.view_count,
            };
            return next;
          });
        },
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (joined) {
          void prependFirstPage();
          return;
        }
        joined = true;
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [tab, coords, creatorId, q, cat]);

  // Sentinel: ask for the next page while the reader approaches the floor.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !cursor) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void request(cursor, "append");
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, tab, coords, creatorId]);

  if (items.length === 0 && !loading) {
    if (locating) {
      return (
        <div className="flex flex-col gap-4 sm:gap-5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      );
    }
    if (tab === "nearby" && geo === "unavailable") {
      return (
        <Notice>
          Your location is unavailable, so the Nearby wall cannot load. Try
          Latest instead.
        </Notice>
      );
    }
    return (
      <Notice action={emptyAction}>
        {emptyMessage ?? "No notices on this board. Be the first to paste one up."}
      </Notice>
    );
  }

  return (
    <>
      <div
        className={
          layout === "wall"
            ? "w-full columns-1 gap-5 [&>*]:mb-5 [&>*]:break-inside-avoid sm:columns-2 lg:columns-3 2xl:columns-4"
            : layout === "list"
              ? "flex w-full flex-col gap-6"
              : `mx-auto grid w-full items-start gap-6 sm:gap-7 ${
                  wide ? "max-w-none lg:grid-cols-2" : "max-w-[640px]"
                }`
        }
      >
        {items.map((item, index) =>
          layout === "list" ? (
            <PosterRow
              key={item.id}
              item={item}
              index={index}
              viewerId={viewerId}
            />
          ) : (
            <PosterCard
              key={item.id}
              item={item}
              index={index}
              manage={manage}
              onDeleted={removeItem}
              viewerId={viewerId}
            />
          ),
        )}
        {loading ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : null}
      </div>

      {failed ? (
        <div className="mt-6 text-center">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void request(cursor, "append")}
          >
            Try again
          </button>
        </div>
      ) : null}

      {cursor ? (
        <div ref={sentinel} className="mt-6 h-px w-full" aria-hidden />
      ) : (
        !loading && (
          <p className="mt-10 text-center text-sm text-stone">
            {layout === "list"
              ? "You have reached the bottom of your feed."
              : "You have reached the bottom of the wall."}
          </p>
        )
      )}
    </>
  );
}
