"use client";

import { motion, useScroll, useSpring } from "framer-motion";

/**
 * Reading progress as a crimson rule drawn across the top of the page —
 * the marker line running along the top of the board. The spring softens
 * the scrub so the rule glides instead of snapping with the scroll.
 */
export function ScrollInk() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 26,
    restDelta: 0.001,
  });

  return (
    <motion.div
      className="scroll-ink"
      style={{ scaleX }}
      aria-hidden="true"
    />
  );
}
