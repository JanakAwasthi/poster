"use client";

import { useEffect } from "react";

import { markViewed } from "@/lib/actions/interactions";

/**
 * Counts this visit through `record_poster_view` (deduped per viewer per
 * day by the database). Deliberately holds no state — a render-side write
 * would also fire during prefetching, which is not a real visit.
 */
export function ViewTracker({ posterId }: { posterId: string }) {
  useEffect(() => {
    void markViewed(posterId);
  }, [posterId]);

  return null;
}
