import type { Metadata } from "next";

import { requireAuth } from "@/lib/auth";
import {
  NotificationsList,
  type NotificationView,
} from "@/components/notifications-list";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Likes, replies, follows and moderation decisions.",
};

/**
 * Newest first, capped at 50 — the bell badge covers the rest, and an
 * endless archive belongs in a batch-clear flow, not this list.
 */
export default async function NotificationsPage() {
  const session = await requireAuth();

  const { data } = await session.supabase
    .from("notifications")
    .select(
      `id, type, entity_type, entity_id, read_at, created_at,
       actor:notifications_actor_id_fkey(id, username, full_name, avatar_url)`.replace(
        /\s+/g,
        " ",
      ),
    )
    .order("created_at", { ascending: false })
    .limit(50);

  const items = (data ?? []) as unknown as NotificationView[];

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="eyebrow mb-2">The board hears back</p>
        <h1 className="font-display text-3xl sm:text-4xl">Notifications</h1>
        <p className="mt-2 text-ink-soft">
          Reactions to your notices, new followers, and moderator decisions.
        </p>
      </header>

      <NotificationsList items={items} selfId={session.userId} />
    </main>
  );
}
