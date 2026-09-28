"use client";

import { MotionConfig } from "framer-motion";

/**
 * The one place MotionConfig lives. framer-motion is not a client module by
 * itself, so the root layout (a server component) cannot render it directly —
 * this thin boundary hands every animation in the tree the same reduced-motion
 * contract.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
