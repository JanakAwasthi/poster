import Link from "next/link";

import { clampText } from "@/lib/format";

type Props = {
  text: string;
  href: string;
  previewLength?: number;
  className?: string;
};

export function ExpandableText({ text, href, previewLength = 400, className }: Props) {
  const clean = text.replace(/\s+/g, " ").trim();
  const preview = clampText(clean, previewLength);
  const expandable = clean.length > preview.length;

  if (!expandable) {
    return <p className={className}>{preview}</p>;
  }

  return (
    <>
      <p className={className}>{preview}</p>
      <Link
        href={href}
        className="mono mt-1 inline-block text-xs uppercase tracking-[0.1em] text-stone transition-colors hover:text-ink"
      >
        Show more
      </Link>
    </>
  );
}
