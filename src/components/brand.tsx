export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 34"
      aria-hidden="true"
      className={className}
      fill="none"
    >
      {/* A sheet of paper, pinned slightly askew. */}
      <path
        d="M7.4 4.6h14.2l5.4 5.4v18.6a1.6 1.6 0 0 1-1.6 1.6H7.4A1.6 1.6 0 0 1 5.8 28.6V6.2a1.6 1.6 0 0 1 1.6-1.6Z"
        transform="rotate(-5 16 17)"
        fill="currentColor"
        opacity="0.1"
      />
      <path
        d="M7.4 4.6h14.2l5.4 5.4v18.6a1.6 1.6 0 0 1-1.6 1.6H7.4A1.6 1.6 0 0 1 5.8 28.6V6.2a1.6 1.6 0 0 1 1.6-1.6Z"
        transform="rotate(-5 16 17)"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M21.6 4.6v4.2a1.2 1.2 0 0 0 1.2 1.2h4.2"
        transform="rotate(-5 16 17)"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M10 16.4h11M10 20.2h11M10 24h6.5"
        transform="rotate(-5 16 17)"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.6"
      />
      {/* The pin — the only crimson on the mark. */}
      <circle cx="25.6" cy="7.4" r="3.4" fill="var(--crimson)" />
      <circle
        cx="25.6"
        cy="7.4"
        r="3.4"
        stroke="var(--paper)"
        strokeWidth="1.4"
      />
    </svg>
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
        className="deva text-[0.85rem] leading-none text-crimson"
      >
        पोस्टर
      </span>
    </span>
  );
}
