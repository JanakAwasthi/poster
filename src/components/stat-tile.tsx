"use client";

import Link from "next/link";
import { useIsomorphicLayoutEffect } from "framer-motion";
import { useState } from "react";

import { compactCount } from "@/lib/format";

type Props = {
  href: string;
  label: string;
  hint: string;
  count: number;
  icon: React.ReactNode;
  delay: number;
  alert?: boolean;
};

/**
 * One dashboard tile: the count tallies up from zero a beat after the tile
 * finishes pasting in, the way a clerk marks up the day's numbers. The
 * server already renders the final figure, so no-JS readers and hydration
 * see the real value; only the entrance replays. Reduced-motion users keep
 * the still figure.
 */
export function StatTile({
  href,
  label,
  hint,
  count,
  icon,
  delay,
  alert = false,
}: Props) {
  const [shown, setShown] = useState(count);

  useIsomorphicLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const timer = window.setTimeout(() => {
      const start = performance.now();
      const duration = 700;
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        setShown(Math.round(count * eased));
        if (p < 1) frame = window.requestAnimationFrame(tick);
      };
      frame = window.requestAnimationFrame(tick);
    }, delay + 320);

    setShown(0);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
  }, [count, delay]);

  return (
    <Link
      href={href}
      className="notice rise-in relative block p-4 transition-colors hover:bg-wall"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.1em] text-stone">
          {label}
        </span>
        {icon}
      </div>
      <p
        className={`mono mt-2 font-display text-4xl leading-none ${
          alert && count > 0 ? "text-crimson" : "text-ink"
        }`}
      >
        {compactCount(shown)}
      </p>
      <p className="mt-1.5 truncate text-xs text-stone">{hint}</p>
    </Link>
  );
}
