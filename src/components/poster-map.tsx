"use client";

import dynamic from "next/dynamic";

import type { PosterMapProps } from "./poster-map-canvas";

/**
 * Leaflet touches `window` on import, so the canvas loads client-only. The
 * wrapper is itself a client component — Next disallows `ssr: false` from a
 * Server Component, and this keeps the dynamic import one hop from the leaf.
 */
const PosterMapCanvas = dynamic(() => import("./poster-map-canvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[240px] place-items-center border border-line-strong bg-wall text-sm text-stone">
      Loading map…
    </div>
  ),
});

export function PosterMap(props: PosterMapProps) {
  return <PosterMapCanvas {...props} />;
}
