import type { LucideIcon } from "lucide-react";
import {
  Ad,
  BadgePercent,
  BookOpen,
  Briefcase,
  Building,
  CalendarDays,
  Car,
  Cpu,
  GraduationCap,
  HeartHandshake,
  Home,
  Landmark,
  Megaphone,
  Newspaper,
  Plane,
  Rocket,
  Search,
  ShoppingBag,
  Siren,
  Store,
  Tag,
  Trophy,
  Utensils,
  Users,
  Wrench,
} from "lucide-react";

/**
 * `categories.icon` stores lucide *names* as text ("calendar-days") from the
 * seed in 0001_core.sql. Rendering the column directly would print the raw
 * string, so every icon goes through this map. Unknown names fall back to Tag.
 */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  ad: Ad,
  briefcase: Briefcase,
  home: Home,
  building: Building,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  "calendar-days": CalendarDays,
  store: Store,
  wrench: Wrench,
  "shopping-bag": ShoppingBag,
  search: Search,
  users: Users,
  megaphone: Megaphone,
  siren: Siren,
  "badge-percent": BadgePercent,
  car: Car,
  utensils: Utensils,
  trophy: Trophy,
  cpu: Cpu,
  plane: Plane,
  rocket: Rocket,
  landmark: Landmark,
  "heart-handshake": HeartHandshake,
  newspaper: Newspaper,
  tag: Tag,
};

export function CategoryIcon({
  name,
  className,
}: {
  name?: string | null;
  className?: string;
}) {
  const Icon = (name ? CATEGORY_ICONS[name] : null) ?? Tag;
  return <Icon className={className} aria-hidden="true" />;
}
