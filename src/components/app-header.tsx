"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Bookmark,
  House,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Settings,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

import type { ProfileRow } from "@/lib/db-types";
import { imageUrl } from "@/lib/image";
import { getBrowserClient } from "@/lib/supabase/client";
import { Mark, Wordmark } from "./brand";
import { HeaderSearchInput } from "./header-search-input";
import { ScrollInk } from "./scroll-ink";

type Props = {
  profile: ProfileRow | null;
  unreadNotifications: number;
  unreadMessages: number;
};

type NavLink = {
  key: string;
  label: string;
  icon: typeof House;
  href: string;
  badge?: number;
};

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function badgeLabel(count: number): string {
  return count > 9 ? "9+" : String(count);
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="mono badge-live ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-crimson px-1 text-[0.625rem] font-bold text-white">
      {badgeLabel(count)}
    </span>
  );
}

/**
 * Signed-in chrome: primary nav, the crimson Post button, unread badges and
 * the account menu. The (app) layout passes counts down after reading them
 * with the session; two narrow realtime channels below say when to re-read
 * them (router.refresh() — this component never fetches data itself).
 * One owner per topic: a channel's postgres bindings are frozen at
 * subscribe(), so both channels are fully bound before either subscribes.
 */
export function AppHeader({
  profile,
  unreadNotifications,
  unreadMessages,
}: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenus = () => {
    setMenuOpen(false);
    setNavOpen(false);
  };

  const navItems: NavLink[] = [
    { key: "home", href: "/home", label: "Home", icon: House },
    { key: "saved", href: "/saved", label: "Saved", icon: Bookmark },
    {
      key: "messages",
      href: "/messages",
      label: "Messages",
      icon: MessageSquare,
      badge: unreadMessages,
    },
  ];

  const clusterItems: NavLink[] = [
    {
      key: "notifications",
      href: "/notifications",
      label: "Notification",
      icon: Bell,
      badge: unreadNotifications,
    },
    {
      key: "you",
      href: profile ? `/profile/${profile.id}` : "/login",
      label: "You",
      icon: User,
    },
  ];

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [menuOpen]);

  // Live badges. The layout reads both counts server-side, so one event
  // costs one refresh of the current route — no polling, no client fetch.
  // A later SUBSCRIBED than the first means a reconnect: refetch in case
  // events were missed while the socket was down.
  const profileId = profile?.id ?? null;
  useEffect(() => {
    if (!profileId) return;
    const client = getBrowserClient();
    const refresh = () => router.refresh();
    let notifyJoined = false;
    let inboxJoined = false;

    const notifications = client
      .channel(`notifications:${profileId}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${profileId}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${profileId}` },
        refresh,
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (notifyJoined) refresh();
        notifyJoined = true;
      });

    // No filter: RLS already scopes delivery to this member's conversations,
    // and a sender filter would drop the system rows (sender_id IS NULL).
    const inbox = client
      .channel(`inbox:${profileId}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (inboxJoined) refresh();
        inboxJoined = true;
      });

    return () => {
      void client.removeChannel(notifications);
      void client.removeChannel(inbox);
    };
  }, [profileId, router]);

  async function signOut() {
    await getBrowserClient().auth.signOut();
    router.replace("/");
    router.refresh();
  }

  const isStaff = profile?.role === "moderator" || profile?.role === "admin";
  const displayName =
    profile?.full_name?.trim() || profile?.username || "your account";
  const initial = (profile?.full_name || profile?.username || "?")
    .trim()
    .charAt(0)
    .toUpperCase();
  // avatar_url is either an external URL (Google sign-in) or a private
  // storage path served through /api/image.
  const avatarSrc = !profile?.avatar_url
    ? null
    : profile.avatar_url.startsWith("http")
      ? profile.avatar_url
      : imageUrl("avatars", profile.avatar_url);

  return (
    <header className="sticky top-0 z-[1100] border-b border-line bg-board">
      <ScrollInk />
      <div className="shell header-bar h-14">
        <div className="header-left">
          <Link
            href="/home"
            className="flex shrink-0 items-center gap-2.5 text-board-ink transition-colors hover:text-amber"
            aria-label="Poster, home"
          >
            <Mark className="h-7 w-7" />
            <span className="hidden xs:inline">
              <Wordmark />
            </span>
          </Link>

          <nav
            className="hidden items-center gap-1.5 min-[769px]:flex"
            aria-label="Primary"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={closeMenus}
                  aria-label={
                    item.badge ? `${item.label}, ${item.badge} unread` : item.label
                  }
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-display text-sm font-semibold uppercase tracking-wide transition-colors duration-200 ${
                    active
                      ? "border-amber bg-amber text-board"
                      : "border-transparent text-board-ink/75 hover:border-amber hover:bg-amber hover:text-board"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden xl:inline">{item.label}</span>
                  <UnreadBadge count={item.badge ?? 0} />
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="header-center hidden min-[769px]:block">
          <HeaderSearchInput />
        </div>

        <div className="header-right gap-1.5 sm:gap-2">
          <Link
            href="/create"
            className="btn btn-signal !gap-1.5 !px-3 !text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Post</span>
          </Link>

          {clusterItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={closeMenus}
                aria-label={
                  item.badge
                    ? `${item.label}, ${item.badge} unread`
                    : item.label
                }
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-display text-sm font-semibold uppercase tracking-wide transition-colors duration-200 ${
                  item.key === "you" ? "hidden min-[1025px]:inline-flex" : ""
                } ${
                  active
                    ? "border-amber bg-amber text-board"
                    : "border-transparent text-board-ink/75 hover:border-amber hover:bg-amber hover:text-board"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden xl:inline">{item.label}</span>
                <UnreadBadge count={item.badge ?? 0} />
              </Link>
            );
          })}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-board-ink/40 bg-board-ink/10 font-display text-sm font-bold text-board-ink transition-colors hover:border-amber hover:text-amber"
              aria-label={`Account menu for ${displayName}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              {avatarSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarSrc}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                initial
              )}
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="notice absolute right-0 top-11 w-56 overflow-hidden py-1"
              >
                <div className="border-b border-line px-4 py-3">
                  <p className="truncate text-sm font-semibold text-ink">
                    {displayName}
                  </p>
                  {profile?.username && (
                    <p className="mono truncate text-stone">
                      @{profile.username}
                    </p>
                  )}
                </div>
                <MenuLink href="/settings" icon={Settings} onClose={closeMenus}>
                  Settings
                </MenuLink>
                {isStaff && (
                  <MenuLink href="/moderation" icon={ShieldCheck} onClose={closeMenus}>
                    Moderation
                  </MenuLink>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={signOut}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-ink-soft transition-colors hover:bg-wall hover:text-ink"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setNavOpen((open) => !open)}
            className="rounded-lg p-2.5 text-board-ink/75 transition-colors hover:bg-board-ink/10 hover:text-amber min-[769px]:hidden"
            aria-label={navOpen ? "Close menu" : "Open menu"}
            aria-expanded={navOpen}
          >
            {navOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {navOpen && (
        <nav
          aria-label="Primary mobile"
          className="shell border-t border-board-ink/15 bg-board py-2 min-[769px]:hidden"
        >
          {[...navItems, ...clusterItems].map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={closeMenus}
                aria-label={
                  item.badge ? `${item.label}, ${item.badge} unread` : item.label
                }
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 font-display text-sm font-semibold uppercase tracking-wide transition-colors ${
                  active
                    ? "border-amber bg-amber text-board"
                    : "border-transparent text-board-ink/75 hover:bg-board-ink/10 hover:text-board-ink"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
                <UnreadBadge count={item.badge ?? 0} />
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}

function MenuLink({
  href,
  icon: Icon,
  onClose,
  children,
}: {
  href: string;
  icon: typeof User;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClose}
      className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:bg-wall hover:text-ink"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {children}
    </Link>
  );
}
