"use client";

import { useState } from "react";

import { clampText } from "@/lib/format";

type Props = {
  text: string;
  previewLength?: number;
  className?: string;
};

export function ExpandableText({ text, previewLength = 400, className }: Props) {
  const [open, setOpen] = useState(false);
  const clean = text.replace(/\s+/g, " ").trim();
  const preview = clampText(clean, previewLength);
  const expandable = clean.length > preview.length;

  if (!expandable) {
    return <p className={className}>{preview}</p>;
  }

  return (
    <>
      <p className={className}>{open ? clean : preview}</p>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="mono mt-1 text-xs uppercase tracking-[0.1em] text-stone transition-colors hover:text-ink"
      >
        {open ? "Show less" : "Show more"}
      </button>
    </>
  );
}
