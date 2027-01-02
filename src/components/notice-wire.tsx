import Link from "next/link";

type WireItem = { id: string; title: string };

/**
 * The wire — a departure-board strip of what just went up, crawling left
 * across the board. The track renders the set twice so the loop is
 * seamless (`translateX(-50%)`); the second copy is decorative and removed
 * from the accessibility tree. Hover pauses the crawl; reduced motion gets
 * a static, horizontally scrollable row.
 */
export function NoticeWire({ items }: { items: WireItem[] }) {
  if (items.length < 2) return null;
  const live = items.slice(0, 8);

  return (
    <section
      aria-label="Latest notices"
      className="notice-wire flex h-9 items-stretch overflow-hidden rounded-lg border border-line-strong bg-board"
    >
      <span className="flex shrink-0 items-center border-r border-board-ink/25 bg-board px-3 font-display text-xs font-bold uppercase tracking-[0.18em] text-board-ink">
        Just in
      </span>
      <div className="wire-window min-w-0 flex-1">
        <div className="wire-track">
          {live.map((item) => (
            <span key={item.id} className="wire-cell">
              <Link
                href={`/poster/${item.id}`}
                className="wire-item mono text-xs uppercase tracking-[0.1em] text-board-ink/80 transition-colors hover:text-board-ink"
              >
                {item.title}
              </Link>
              <span className="px-2 text-[0.55rem] text-board-ink/40" aria-hidden="true">
                ◆
              </span>
            </span>
          ))}
          {live.map((item) => (
            <span key={`${item.id}-dup`} className="wire-cell" aria-hidden="true">
              <span className="wire-item mono text-xs uppercase tracking-[0.1em] text-board-ink/80">
                {item.title}
              </span>
              <span className="px-2 text-[0.55rem] text-board-ink/40">◆</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
