"use client";

import { useEffect } from "react";

/**
 * Scroll reveals: any element marked `data-reveal` fades up the first time
 * it enters the viewport, then unobserves itself. A MutationObserver also
 * tracks nodes that arrive later (client navigations, infinite feeds), so
 * nothing is ever stranded at opacity 0. Reduced-motion visitors get the
 * final state immediately. The hidden start state only applies under
 * `html.js` (set by the head script) — no-JS readers always see content.
 */
export function RevealObserver() {
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" },
    );

    function track(node: Node) {
      if (!(node instanceof HTMLElement)) return;
      if (!node.matches("[data-reveal]")) return;
      if (node.classList.contains("is-revealed")) return;
      if (reduced) {
        node.classList.add("is-revealed");
        return;
      }
      observer.observe(node);
    }

    function scan(root: ParentNode) {
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach(track);
    }

    scan(document.body);

    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          track(node);
          if (node instanceof Element) scan(node);
        }
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, []);

  return null;
}
