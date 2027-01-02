"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, House, MessageSquare, Search, User } from "lucide-react";

import { runWallSearch } from "./header-search-input";

type Props = {
  /** Signed-in member — the You tab opens their profile; guests go to log in. */
  profileId: string | null;
};

type Cell = {
  key: string;
  href?: string;
  label: string;
  icon: typeof House;
  action?: "search";
};

/**
 * Fixed bottom navigation for phones (max-width: 768px), where the header
 * drops its desktop nav. It sits outside <header> and <main> so the header
 * gates and the feed's own link rules stay untouched, and body
 * padding-bottom in globals.css keeps the footer clear of it. The Search
 * cell opens a full-width bar docked above the bar itself (fixed, so it
 * overlays rather than pushes — no layout shift): typing and Enter lands
 * on the wall at ?q=, never a panel.
 */
export function MobileBottomNav({ profileId }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [term, setTerm] = useState("");

  const cells: Cell[] = [
    { key: "home", href: "/home", label: "Home", icon: House },
    { key: "saved", href: "/saved", label: "Saved", icon: Bookmark },
    { key: "messages", href: "/messages", label: "Messages", icon: MessageSquare },
    { key: "search", label: "Search", icon: Search, action: "search" },
    {
      key: "you",
      href: profileId ? `/profile/${profileId}` : "/login",
      label: "You",
      icon: User,
    },
  ];

  const isActive = (href: string) =>
    href === "/home"
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  /* Same-lock contract as the masthead bar: the instant-clear effect and
     a simultaneous empty Enter can resolve to the same href, and a
     duplicate router.replace restarts the fetch. Reset on pathname
     change and popstate. */
  const lastIssued = useRef<{ href: string; at: number } | null>(null);
  const go = useCallback((href: string, replace: boolean) => {
    const now = Date.now();
    const last = lastIssued.current;
    if (last && last.href === href && now - last.at < 2000) return;
    lastIssued.current = { href, at: now };
    if (replace) router.replace(href);
    else router.push(href);
  }, [router]);

  useEffect(() => {
    lastIssued.current = null;
  }, [pathname]);

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchOpen(false);
    const current = `${pathname}${window.location.search}`;
    const { href, replace } = runWallSearch(
      pathname,
      window.location.search,
      term,
    );
    if (href === current) return;
    go(href, replace);
  }

  /* Same contract as the masthead bar: clearing the text while a `?q=`
     is active drops the query immediately, so the feed behind the open
     bar never sits filtered under an empty input. */
  const prevTerm = useRef(term);
  useEffect(() => {
    const wasNonEmpty = prevTerm.current !== "";
    prevTerm.current = term;
    if (!wasNonEmpty || term !== "") return;
    if (!new URLSearchParams(window.location.search).get("q")) return;
    const { href, replace } = runWallSearch(pathname, window.location.search, "");
    const current = `${pathname}${window.location.search}`;
    if (href === current) return;
    go(href, replace);
  }, [term, pathname, go]);

  const focusBorder =
    pathname === "/home" ? "focus:border-sky" : "focus:border-board-ink";

  return (
    <>
      {searchOpen && (
        <div className="fixed inset-x-0 bottom-16 z-[1051] hidden border-t border-board-ink/20 bg-board p-2 max-[768px]:block">
          <form
            role="search"
            onSubmit={submitSearch}
            className="flex items-center gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-board-ink/60"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                aria-label="Search"
                placeholder="Search"
                autoFocus
                value={term}
                onChange={(event) => setTerm(event.currentTarget.value)}
                className={`w-full rounded-lg border border-board-ink/25 bg-board-ink/10 py-2 pl-8 pr-3 font-display text-sm font-semibold uppercase tracking-wide text-board-ink/60 outline-none placeholder:text-board-ink/60 ${focusBorder}`}
              />
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="shrink-0 px-2 py-2 font-display text-sm font-semibold uppercase tracking-wide text-board-ink/70 transition-colors hover:text-board-ink"
            >
              Cancel
            </button>
          </form>
        </div>
      )}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-[1050] hidden h-16 border-t border-board-ink/20 bg-board max-[768px]:flex"
      >
        {cells.map((cell) => {
          const Icon = cell.icon;
          const cellClass =
            "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 font-display text-[0.65rem] font-semibold uppercase tracking-wide transition-colors";
          const iconClass = "h-5 w-5";
          const label = <span className="truncate px-0.5">{cell.label}</span>;

          if (cell.action === "search") {
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSearchOpen((open) => !open)}
                aria-label={cell.label}
                aria-expanded={searchOpen}
                className={`${cellClass} ${
                  searchOpen ? "text-board-ink" : "text-board-ink/70 hover:text-board-ink"
                }`}
              >
                <Icon className={iconClass} aria-hidden="true" />
                {label}
              </button>
            );
          }

          const href = cell.href as string;
          const active = isActive(href);
          return (
            <Link
              key={cell.key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`${cellClass} ${
                active ? "text-board-ink" : "text-board-ink/70 hover:text-board-ink"
              }`}
            >
              <Icon className={iconClass} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
