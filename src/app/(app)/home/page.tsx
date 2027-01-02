import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";

import { loadFeedPage } from "@/lib/actions/feed";
import { CategoryRail } from "@/components/explore-filters";
import { FeedTabs } from "@/components/feed-tabs";
import { HowBand } from "@/components/how-band";
import { NoticeWire } from "@/components/notice-wire";
import { PosterGrid } from "@/components/poster-grid";
import {
  FEED_TABS,
  isFeedTab,
  type FeedPage,
  type FeedTab,
} from "@/lib/feed";
import { placeLabel, relativeTime } from "@/lib/format";
import { requireAuth } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Home",
  description:
    "The whole wall in one place — notices from your circle, your city and the rest of Nepal.",
};

/** `foryou` needs an account; signed-out visitors start on Latest. */
const GUEST_TABS = ["latest", "trending", "nearby"] as const;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstString(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

/**
 * The one wall, and nothing else. A masthead, a slim toolbar — order
 * tabs and the category chips, every state a shareable URL — then the
 * feed with a rail of what is trending beside it. Searching lives in the
 * header input and lands here as `?q=`. How it works stays folded up
 * until the footer calls for it.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await requireAuth();
  const params = await searchParams;
  const q = firstString(params.q);
  const cat = firstString(params.cat);

  const requested = typeof params.tab === "string" ? params.tab : "";
  let tab: FeedTab = isFeedTab(requested)
    ? requested
    : session
      ? "foryou"
      : "latest";
  if (!session && tab === "foryou") tab = "latest";

  const tabs: readonly FeedTab[] = session ? FEED_TABS : GUEST_TABS;
  const keep = { q: q || undefined, cat: cat || undefined };

  const supabase = session?.supabase ?? (await createServerSupabase());
  const [page, wireResult, trendingResult, categoriesResult] =
    await Promise.all([
      loadFeedPage({ tab, q: keep.q, cat: keep.cat }),
      session
        ? Promise.resolve<FeedPage>({ items: [], nextCursor: null })
        : loadFeedPage({ tab: "latest" }),
      loadFeedPage({ tab: "trending" }),
      supabase.from("categories").select("slug, name, icon").order("sort_order"),
    ]);

  const trending = trendingResult.items.slice(0, 5);
  const categories = categoriesResult.data ?? [];
  // The wire belongs to the public board: signed-in visitors go straight
  // to their feed instead of a ticker competing for their attention.
  const wireItems = session
    ? []
    : (tab === "latest" ? page.items : wireResult.items)
        .slice(0, 8)
        .map((item) => ({ id: item.id, title: item.title }));

  const firstName =
    session?.profile?.full_name?.split(" ")[0] ??
    session?.profile?.username ??
    "";

  return (
    <main className="shell py-4 min-[769px]:py-7">
      <div className="mx-auto w-full max-w-[1240px]">
      <header
        data-reveal
        className="flex flex-wrap items-end justify-between gap-4 max-[768px]:flex-col max-[768px]:items-start max-[768px]:gap-3"
      >
        <div className="max-w-2xl">
          {session ? (
            <>
              <p className="eyebrow mb-1.5">Your wall · तपाईंको बोर्ड</p>
              <h1 className="font-display text-3xl sm:text-4xl">
                {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
              </h1>
              <p className="mt-1.5 text-ink-soft">
                {session.profile?.city
                  ? `Fresh notices from the people you follow and from ${session.profile.city}.`
                  : "Fresh notices from the people you follow."}
              </p>
            </>
          ) : (
            <>
              <p className="eyebrow mb-1.5">The wall · बोर्ड</p>
              <h1 className="font-display text-3xl sm:text-5xl">
                Notices across Nepal
              </h1>
              <p className="mt-1.5 text-ink-soft">
                Everything freshly pasted up — rooms, jobs, lost things, events
                and the rest of the neighbourhood gossip.
              </p>
            </>
          )}
        </div>
        <Link
          href={session ? "/create" : "/signup"}
          className="btn btn-signal shrink-0 max-[768px]:w-full"
        >
          {session ? (
            <>
              <Plus className="h-4 w-4" aria-hidden />
              Post a notice
            </>
          ) : (
            <>
              Join and post
              <ArrowRight className="h-4 w-4" aria-hidden />
            </>
          )}
        </Link>
      </header>

      <div className="awning mt-5 max-[768px]:mt-3" aria-hidden />

      {/* The wire: what just went up, crawling across the board. */}
      {wireItems.length > 1 ? (
        <div className="mt-5 max-[768px]:mt-3">
          <NoticeWire items={wireItems} />
        </div>
      ) : null}

      {/* The feed, and the toolbar that drives it. */}
      <div className="mt-5 grid gap-6 max-[768px]:mt-4 min-[1025px]:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {/* Toolbar: order tabs above the category rail — all plain
              links, so every state is a shareable URL. Borderless: the
              tabs and pills float on the page itself. */}
          <div
            data-reveal
            id="categories"
            className="notice toolbar-card scroll-mt-24 border-none bg-transparent"
          >
            <div>
              <FeedTabs tabs={tabs} active={tab} keep={keep} />
              <div className="mt-3 max-[768px]:mt-2">
                <CategoryRail
                  q={q}
                  cat={cat}
                  tab={tab}
                  categories={categories}
                />
              </div>
            </div>
          </div>

          <div className="mt-6 max-[768px]:mt-4">
            <PosterGrid
              key={`${tab}|${q}|${cat}`}
              tab={tab}
              initialItems={page.items}
              initialCursor={page.nextCursor}
              restoreKey={`home|${tab}|${q}|${cat}|${page.seed ?? ""}`}
              layout="list"
              q={keep.q}
              cat={keep.cat}
              viewerId={session?.userId ?? null}
              emptyMessage={
                q
                  ? `No notices match “${q}”.`
                  : cat
                    ? "No notices in this category yet."
                    : undefined
              }
            />
          </div>
        </div>

        <aside className="hidden border-l border-line pl-5 min-[1025px]:block">
          <section
            data-reveal
            className="notice sticky top-24 p-4"
            aria-label="Trending notices"
          >
            <p className="eyebrow">Trending now · चर्चा</p>
            {trending.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">
                Nothing has caught fire yet — be the first to paste something
                up.
              </p>
            ) : (
              <ol className="mt-3 space-y-3.5">
                {trending.map((item, index) => {
                  const place = placeLabel([
                    item.location_label,
                    item.municipality ?? item.city,
                  ]);
                  return (
                    <li key={item.id} className="group flex gap-3">
                      <span
                        className="mono stamp-in mt-0.5 w-5 shrink-0 font-display text-base font-bold leading-tight text-crimson/70"
                        style={{ animationDelay: `${index * 70 + 240}ms` }}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/poster/${item.id}`}
                          className="line-clamp-2 text-sm font-semibold leading-snug text-ink transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-crimson"
                        >
                          {item.title}
                        </Link>
                        <p className="mono mt-0.5 truncate text-xs text-stone">
                          {place ? `${place} · ` : ""}
                          {relativeTime(item.created_at)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </aside>
      </div>

      <HowBand />

      <footer
        aria-label="Legal"
        className="hidden pb-[100px] pt-8 text-center max-[768px]:block"
      >
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-stone">
          <Link
            href="/privacy"
            className="transition-colors hover:text-ink"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className="transition-colors hover:text-ink"
          >
            Terms of Service
          </Link>
        </nav>
      </footer>
      </div>
    </main>
  );
}