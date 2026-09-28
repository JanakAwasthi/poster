"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, X } from "lucide-react";

import { getBrowserClient } from "@/lib/supabase/client";
import {
  NotificationsList,
  type NotificationView,
} from "./notifications-list";

type Props = {
  open: boolean;
  onClose: () => void;
  selfId: string;
};

const SELECT = `id, type, entity_type, entity_id, read_at, created_at,
 actor:notifications_actor_id_fkey(id, username, full_name, avatar_url)`
  .replace(/\s+/g, " ");

/**
 * The bell's drawer: notifications arrive in a side panel over the page
 * (the way a social feed shows them) instead of navigating away. It loads
 * on first open, keeps a cached list for instant re-opens, and listens for
 * inserts while visible so the panel never goes stale mid-read.
 */
export function NotificationsPanel({ open, onClose, selfId }: Props) {
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [failed, setFailed] = useState(false);

  // Escape is the universal "shut the drawer".
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Fetch on every open (swapping in place), and stay subscribed while
  // visible so a fresh like lights up the panel you are reading.
  useEffect(() => {
    if (!open) return;
    const client = getBrowserClient();
    let cancelled = false;
    let rejoined = false;

    async function load() {
      try {
        const { data, error } = await client
          .from("notifications")
          .select(SELECT)
          .order("created_at", { ascending: false })
          .limit(50);
        if (cancelled) return;
        if (error) throw error;
        setItems((data ?? []) as unknown as NotificationView[]);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void load();

    const channel = client
      .channel(`notifications:panel:${selfId || "me"}`, {
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications" },
        () => void load(),
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // A re-subscribe means the socket dropped: refetch to catch up.
        if (rejoined) void load();
        rejoined = true;
      });

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [open, selfId]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-x-0 bottom-0 top-14 z-[1150] bg-board/50 backdrop-blur-[2px]"
          />

          <motion.aside
            key="panel"
            role="dialog"
            aria-label="Notifications"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="fixed bottom-0 right-0 top-14 z-[1200] flex w-full flex-col border-l border-line-strong bg-card sm:w-[26rem]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="eyebrow">The board hears back</p>
                <h2 className="mt-1.5 font-display text-xl leading-none">
                  Notifications
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-stone transition-colors hover:bg-wall hover:text-ink"
                aria-label="Close notifications"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {items === null && !failed ? (
                <p className="flex items-center justify-center gap-2 py-10 text-sm text-stone">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Loading…
                </p>
              ) : failed && items === null ? (
                <p className="py-10 text-center text-sm text-ink-soft">
                  Could not load notifications. Try again by reopening the
                  panel.
                </p>
              ) : (
                <NotificationsList
                  items={items ?? []}
                  selfId={selfId}
                  onNavigate={onClose}
                  compact
                />
              )}
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
