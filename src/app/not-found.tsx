import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-7 bg-wall px-6 py-16 text-center">
      <Link href="/" className="flex items-center gap-3" aria-label="Poster home">
        <span className="flex h-9 w-9 items-center justify-center bg-amber font-display text-xl font-bold text-on-accent">
          P
        </span>
        <span className="font-display text-2xl uppercase tracking-[0.2em]">
          Poster
        </span>
      </Link>

      <p className="mono text-sm font-semibold uppercase tracking-[0.3em] text-crimson">
        Error 404 · not on the board
      </p>
      <h1 className="font-display text-5xl leading-[1.05] sm:text-7xl">
        Nothing pasted here.
      </h1>
      <p className="max-w-md text-ink-soft">
        This address isn&apos;t on the wall — the notice may have come down, or
        the link is wrong. The rest of the board is still up.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="btn btn-primary">
          Back to the landing
        </Link>
        <Link href="/home" className="btn btn-ghost">
          Browse the wall
        </Link>
      </div>
    </main>
  );
}
