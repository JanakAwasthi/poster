"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-wall px-6 py-16">
      <div className="notice w-full max-w-lg border border-crimson/40 p-6 sm:p-8">
        <p className="eyebrow text-crimson">Error · the board jammed</p>
        <h1 className="mt-3 font-display text-4xl">
          Something fell off the wall.
        </h1>
        <p className="mt-3 text-ink-soft">
          An unexpected error interrupted this page. Try again, or head back to
          the wall.
        </p>
        {error.digest ? (
          <p className="mono mt-4 text-xs text-stone">Ref: {error.digest}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => retry()} className="btn btn-primary">
            Try again
          </button>
          <Link href="/home" className="btn btn-ghost">
            Back to the wall
          </Link>
        </div>
      </div>
    </main>
  );
}
