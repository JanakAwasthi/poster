"use client";

import { useEffect, useState } from "react";

/* The wall's own copy of the landing's three steps: `/` redirects signed-in
   visitors away, so `/home#how` is the How it works they can actually reach.
   The band itself stays folded up until someone asks for it — the footer's
   How it works link (or a `#how` URL) is what puts it on the wall. */
const HOW_STEPS = [
  {
    n: "01",
    title: "Pick your spot",
    body: "Choose an area, or let Poster use your location once. Neighbours only ever see the part of town you posted to — never where you were standing.",
  },
  {
    n: "02",
    title: "Write the notice",
    body: "A title, a few lines, a photo if you have one. Twenty-four categories, so people can follow just the parts of the board they care about.",
  },
  {
    n: "03",
    title: "It goes up",
    body: "Everyone in that area sees it in their feed. Local offices can pin urgent notices — water cuts, road closures, elections — to the top.",
  },
];

export function HowBand() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const show = () => setShown(true);
    if (window.location.hash === "#how") show();
    // Next's hash-only navigation pushes state without a hashchange event,
    // so cover the click directly as well as the initial load and hashchange.
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (anchor?.getAttribute("href")?.includes("#how")) show();
    };
    const onHash = () => {
      if (window.location.hash === "#how") show();
    };
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    document
      .getElementById("how")
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [shown]);

  if (!shown) return null;

  return (
    <section
      id="how"
      data-reveal
      className="scroll-mt-24 border-2 border-ink bg-board text-board-ink"
    >
      <div className="p-5 sm:p-7">
        <p className="eyebrow">How it works · कसरी काम गर्छ</p>
        <h2 className="mt-2 text-2xl text-board-ink sm:text-3xl">
          Post it where it matters.
        </h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-8">
          {HOW_STEPS.map((step) => (
            <li key={step.n} className="border-t-2 border-board-ink/40 pt-3.5">
              <span className="mono text-board-ink">{step.n}</span>
              <h3 className="mt-2 text-lg sm:text-xl">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-board-ink/70">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
