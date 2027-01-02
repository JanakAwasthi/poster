"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";

/**
 * Turn what was typed into the wall's `?q=`: replace in place when we
 * are already on /home (keeping tab and category), push a plain
 * navigation from anywhere else. An empty term clears the query.
 */
export function runWallSearch(
  pathname: string,
  search: string,
  raw: string,
): { href: string; replace: boolean } {
  const value = raw.trim();
  if (pathname !== "/home") {
    return {
      href: value ? `/home?${new URLSearchParams({ q: value })}` : "/home",
      replace: false,
    };
  }
  const params = new URLSearchParams(search);
  if (value) params.set("q", value);
  else params.delete("q");
  const query = params.toString();
  return { href: query ? `/home?${query}` : "/home", replace: true };
}

/**
 * The masthead search bar: a controlled input with a magnifier tucked
 * inside it. Enter performs the search — writing `?q=` on the wall — and
 * never opens a panel; an empty Enter clears the query. The value
 * re-reads from the URL on navigation, so the bar always shows the
 * query the feed is filtering by. The focus border turns blue on the
 * wall itself and keeps the amber it has everywhere else.
 */
export function HeaderSearchInput() {
  const pathname = usePathname();
  const router = useRouter();
  const [term, setTerm] = useState("");

  /* The instant-clear effect and a simultaneous empty Enter both resolve
     to the same href. Issuing router.replace twice restarts the RSC
     fetch and pushes the commit past 700ms, so an identical repeat
     issued within the in-flight window is suppressed. The lock resets on
     mount, on pathname change, and on popstate. */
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
    const sync = () => {
      lastIssued.current = null;
      setTerm(new URLSearchParams(window.location.search).get("q") ?? "");
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pathname]);

  const submit = (raw: string) => {
    const current = `${pathname}${window.location.search}`;
    const { href, replace } = runWallSearch(pathname, window.location.search, raw);
    if (href === current) return;
    go(href, replace);
  };

  /* Clearing the bar must clear the wall too: backspace or the native ✕
     never touches the URL on their own, which would leave `?q=` filtering
     the feed behind an empty input. Fires only on a non-empty -> empty
     transition while a query is actually active, so a cold mount on
     /home?q=... leaves the URL alone. */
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
    <div className="relative w-full">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-board-ink/60"
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label="Search"
        placeholder="Search"
        value={term}
        onChange={(event) => setTerm(event.currentTarget.value)}
        className={`w-full rounded-lg border border-board-ink/25 bg-board-ink/10 py-1.5 pl-8 pr-3 font-display text-sm font-semibold uppercase tracking-wide text-board-ink/60 outline-none transition-colors duration-200 placeholder:text-board-ink/60 hover:border-board-ink ${focusBorder}`}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          submit(event.currentTarget.value);
        }}
      />
    </div>
  );
}
