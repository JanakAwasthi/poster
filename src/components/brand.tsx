/** The Poster mark: the pinned-notice artwork from the brand logo,
 *  cropped to the icon so it stays legible at header sizes. The PNG
 *  carries a circular alpha mask, so no corners or background show. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-mark.png"
      alt=""
      aria-hidden
      className={`shrink-0 rounded-full object-cover ${className}`}
    />
  );
}

export function Wordmark() {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="font-display text-2xl font-bold leading-none tracking-tight">
        Poster
      </span>
      <span
        lang="ne"
        className="deva text-[0.85rem] leading-none text-board-ink/60"
      >
        पोस्टर
      </span>
    </span>
  );
}
