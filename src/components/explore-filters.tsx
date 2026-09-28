import Link from "next/link";

import { CategoryIcon } from "@/components/category-icon";
import { feedHref, type FeedTab } from "@/lib/feed";

type CategoryChip = {
  slug: string;
  name: string;
  icon: string | null;
};

type SharedProps = {
  /** Current search text (`?q=`). */
  q: string;
  /** Current category slug (`?cat=`); empty means "All". */
  cat: string;
  /** Current tab, carried through every link. */
  tab: FeedTab;
};

/**
 * Horizontal chip rail of every category — plain links, shareable URLs,
 * and a rail that scrolls sideways on small screens instead of wrapping.
 * The pills sit borderless on a faint tint; the active one lights up in
 * the amber accent.
 */
export function CategoryRail({
  q,
  cat,
  tab,
  categories,
}: SharedProps & { categories: CategoryChip[] }) {
  return (
    <nav
      aria-label="Filter by category"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 max-[768px]:flex-col max-[768px]:overflow-x-visible"
    >
      <Link
        href={feedHref("/home", tab, { q })}
        aria-current={cat ? undefined : "true"}
        className={`chip shrink-0 rounded-full border-none px-3.5 py-1 ${
          cat ? "bg-ink/5 hover:bg-ink/10" : "bg-amber text-board hover:bg-amber hover:text-board"
        }`}
      >
        All
      </Link>
      {categories.map((category) => {
        const isActive = category.slug === cat;
        return (
          <Link
            key={category.slug}
            href={feedHref("/home", tab, {
              q,
              cat: isActive ? undefined : category.slug,
            })}
            aria-current={isActive ? "true" : undefined}
            className={`chip shrink-0 rounded-full border-none px-3.5 py-1 ${
              isActive
                ? "bg-amber text-board hover:bg-amber hover:text-board"
                : "bg-ink/5 hover:bg-ink/10"
            }`}
          >
            <CategoryIcon
              name={category.icon}
              className="h-3.5 w-3.5 shrink-0"
            />
            {category.name}
          </Link>
        );
      })}
    </nav>
  );
}
