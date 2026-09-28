"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, Copy, Loader2, SendHorizonal, SmilePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  deleteMessage,
  loadMessagesSince,
  loadOlderMessages,
  sendMessage,
  toggleMessageReaction,
} from "@/lib/actions/messages";
import { getBrowserClient } from "@/lib/supabase/client";
import {
  applyReactionGroup,
  messageClock,
  MESSAGE_PAGE_SIZE,
  patchReaction,
  QUICK_REACTIONS,
  type MessageView,
} from "@/lib/messages";

export type ConversationPeer = {
  id: string;
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
};

const SEND_MESSAGES: Record<string, string> = {
  rate_limited: "You're sending messages too quickly — wait a moment.",
  forbidden: "You cannot post in this conversation.",
  bad_id: "That conversation is no longer available.",
  messages_disabled: "This member isn't accepting messages.",
  blocked: "You can't message this member.",
  error: "Message could not be sent. Try again.",
};

/** At most one presence track per this often, however fast the typing. */
const TYPING_TRACK_MS = 1200;
/** After this long with no keystroke, broadcast "stopped typing". */
const TYPING_IDLE_MS = 2500;

type Props = {
  conversationId: string;
  selfId: string;
  peer: ConversationPeer;
  initialMessages: MessageView[];
  initialHasMore: boolean;
};

export function ConversationView({
  conversationId,
  selfId,
  peer,
  initialMessages,
  initialHasMore,
}: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  /** Message id whose quick-reaction menu is open (one at a time). */
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  /** Floating "jump to latest" while the reader is scrolled away. */
  const [showJump, setShowJump] = useState(false);
  /** Message id whose text was just copied (swap Copy → Check briefly). */
  const [copiedId, setCopiedId] = useState<string | null>(null);
  /** Message id armed for deletion — a second click confirms. */
  const [armedDelete, setArmedDelete] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  // When set, the next [messages] effect restores scroll position instead of
  // jumping to the bottom (used when prepending an older page).
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);
  // Newest message id as of the previous run — lets the effect tell an
  // append (chase it) from a reaction/edit patch (never scroll).
  const lastIdRef = useRef<string | null>(null);
  // Timestamp of the newest message we hold — the reconnect catch-up keys on it.
  const lastSeen = useRef<string | null>(null);
  // Presence plumbing lives in the channel's closure; the composer only ever
  // calls through this handle (or a no-op before the channel mounts).
  const setTyping = useRef<(typing: boolean) => void>(() => {});
  const typingIdle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const newest = messages[messages.length - 1];
    if (newest) lastSeen.current = newest.created_at;
  }, [messages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const anchor = olderAnchor.current;
    if (anchor) {
      olderAnchor.current = null;
      el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
      return;
    }
    const newest = messages[messages.length - 1];
    const nextId = newest?.id ?? null;
    const prevId = lastIdRef.current;
    lastIdRef.current = nextId;
    if (!newest || nextId === prevId) return;
    if (prevId === null) {
      // First paint: land on the newest message instantly, no smooth chase.
      el.scrollTop = el.scrollHeight;
      setShowJump(false);
      return;
    }
    // A message was appended: follow it only when we sent it or are already
    // near the bottom — reading history must not get yanked down.
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 240;
    if (newest.sender_id === selfId || nearBottom) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      setShowJump(false);
    }
  }, [messages, selfId]);

  // Realtime is an enhancement: our own sends append from the action result,
  // and this channel catches the other member's messages when the realtime
  // publication is enabled. Dedupes by id either way. The topic is this
  // component's alone — a channel's postgres bindings are frozen at
  // subscribe(), so it cannot share one. On reconnect (a later SUBSCRIBED
  // than the first) we tail-fetch whatever the socket missed while down.
  useEffect(() => {
    const client = getBrowserClient();
    let joined = false;
    const channel = client
      .channel(`chat:${conversationId}`, {
        // Hold SUBSCRIBED until the server confirms replication: the
        // catch-up below then covers every row up to that instant.
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          // Realtime rows are raw `messages` columns — no reactions yet, and
          // none can exist for a message that just landed.
          const row = payload.new as unknown as Omit<MessageView, "reactions">;
          setMessages((current) =>
            current.some((m) => m.id === row.id)
              ? current
              : [...current, { ...row, reactions: [] }],
          );
        },
      )
      // A soft delete lands as a row UPDATE: stamp it locally, keeping the
      // reactions we already hold (the tombstone shows none anyway).
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as unknown as Omit<MessageView, "reactions">;
          setMessages((current) =>
            current.map((m) =>
              m.id === row.id ? { ...row, reactions: m.reactions } : m,
            ),
          );
        },
      )
      // Reaction toggles arrive as row INSERTs/DELETEs (the PK is the whole
      // toggle key). Unfiltered at the socket — RLS only emits rows we may
      // read — then patched locally; unknown message ids are a no-op, so a
      // stale event for a message we never loaded simply falls through.
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_reactions" },
        (payload) => {
          const row = payload.new as unknown as {
            message_id: string;
            user_id: string;
            emoji: string;
          };
          setMessages((current) =>
            patchReaction(current, row.message_id, row.emoji, row.user_id, true),
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "message_reactions" },
        (payload) => {
          // DELETE payloads carry only the primary key columns in `old`.
          const row = payload.old as unknown as {
            message_id: string;
            user_id: string;
            emoji: string;
          };
          setMessages((current) =>
            patchReaction(current, row.message_id, row.emoji, row.user_id, false),
          );
        },
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (!joined) {
          joined = true;
          return;
        }
        const after = lastSeen.current;
        if (!after) return;
        void loadMessagesSince(conversationId, after)
          .then((result) => {
            if (!result.ok) return;
            setMessages((current) => {
              const seen = new Set(current.map((m) => m.id));
              const missed = result.messages.filter((row) => !seen.has(row.id));
              return missed.length ? [...current, ...missed] : current;
            });
          })
          // Offline mid-fetch: the next event or reload reconciles.
          .catch(() => undefined);
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [conversationId]);

  // Presence: its own topic (typing meta must not ride a postgres channel).
  // Each side broadcasts itself with track(); we read the peer from the flat
  // state — presence keys are opaque server-side, so we filter on the
  // user_id we wrote into the meta instead of trusting the key. Receiving is
  // on from the start (sync listener + config).
  useEffect(() => {
    const client = getBrowserClient();
    type PresenceMeta = { user_id: string; online_at: number; typing: boolean };
    const channel = client
      .channel(`chat:${conversationId}:typing`, {
        config: { presence: { enabled: true } },
      })
      .on("presence", { event: "sync" }, () => {
        const metas = Object.values(channel.presenceState<PresenceMeta>()).flat();
        const peerMetas = metas.filter((meta) => meta.user_id === peer.id);
        setPeerOnline(peerMetas.length > 0);
        setPeerTyping(peerMetas.some((meta) => meta.typing === true));
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        void channel
          .track({ user_id: selfId, online_at: Date.now(), typing: false })
          // Track is best-effort: presence failing must never break the chat.
          .catch(() => undefined);
      });

    let trackedAt = 0;
    setTyping.current = (typing: boolean) => {
      const now = Date.now();
      if (typingIdle.current) {
        clearTimeout(typingIdle.current);
        typingIdle.current = null;
      }
      if (typing) {
        if (now - trackedAt < TYPING_TRACK_MS) return;
        trackedAt = now;
        void channel
          .track({ user_id: selfId, online_at: now, typing: true })
          .catch(() => undefined);
        typingIdle.current = setTimeout(() => {
          typingIdle.current = null;
          trackedAt = 0;
          void channel
            .track({ user_id: selfId, online_at: Date.now(), typing: false })
            .catch(() => undefined);
        }, TYPING_IDLE_MS);
        return;
      }
      trackedAt = 0;
      void channel
        .track({ user_id: selfId, online_at: now, typing: false })
        .catch(() => undefined);
    };

    return () => {
      setTyping.current = () => {};
      if (typingIdle.current) {
        clearTimeout(typingIdle.current);
        typingIdle.current = null;
      }
      void client.removeChannel(channel);
    };
  }, [conversationId, peer.id, selfId]);

  // Escape closes the reaction menu; the transparent backdrop handles
  // taps/clicks anywhere else.
  useEffect(() => {
    if (reactingTo === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReactingTo(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reactingTo]);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  // Escape backs out of any in-flight UI state: the delete confirmation
  // and the reaction picker.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setArmedDelete(null);
      setReactingTo(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function copyMessage(m: MessageView) {
    if (m.deleted_at) return;
    try {
      await navigator.clipboard.writeText(m.body);
      setCopiedId(m.id);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error("Could not copy that message.");
    }
  }

  /**
   * Two-step delete: the first click arms the message, the second sends the
   * soft delete. The action result carries the tombstoned row, so both our
   * copy and the realtime UPDATE echo reconcile to the same state.
   */
  async function removeMessage(m: MessageView) {
    if (m.deleted_at || m.sender_id !== selfId) return;
    if (armedDelete !== m.id) {
      setArmedDelete(m.id);
      setReactingTo(null);
      return;
    }
    setArmedDelete(null);
    const result = await deleteMessage(m.id);
    if (result.ok) {
      setMessages((current) =>
        current.map((row) =>
          row.id === m.id
            ? { ...row, deleted_at: result.message.deleted_at }
            : row,
        ),
      );
      toast.success("Message deleted.");
    } else if (result.error === "not_found") {
      setMessages((current) =>
        current.map((row) =>
          row.id === m.id ? { ...row, deleted_at: new Date().toISOString() } : row,
        ),
      );
    } else if (result.error === "forbidden") {
      toast.error("You can only delete your own messages.");
    } else {
      toast.error("Could not delete that message.");
    }
  }

  /**
   * Toggle one emoji for the viewer: optimistic patch first (the socket will
   * also echo our own write, which the patch de-dupes), then reconcile with
   * the server's read-back of the whole emoji group. A failure rolls the
   * optimistic row back.
   */
  async function toggleReaction(messageId: string, emoji: string) {
    const message = messages.find((m) => m.id === messageId);
    if (!message || message.deleted_at) return;
    const next = !message.reactions.some(
      (r) => r.emoji === emoji && r.userIds.includes(selfId),
    );
    setReactingTo(null);
    setMessages((current) => patchReaction(current, messageId, emoji, selfId, next));

    const result = await toggleMessageReaction(messageId, emoji, next);
    if (result.ok) {
      setMessages((current) => applyReactionGroup(current, messageId, result.reaction));
    } else {
      setMessages((current) => patchReaction(current, messageId, emoji, selfId, !next));
      toast.error("Could not update that reaction.");
    }
  }

  async function sendDraft() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const result = await sendMessage(conversationId, body);
    if (result.ok) {
      setDraft("");
      setTyping.current(false);
      const row = result.message;
      setMessages((current) =>
        current.some((m) => m.id === row.id) ? current : [...current, row],
      );
    } else {
      toast.error(SEND_MESSAGES[result.error] ?? "Message could not be sent. Try again.");
    }
    setSending(false);
  }

  async function loadOlder() {
    if (!hasMore || olderLoading || messages.length === 0) return;
    const el = scrollRef.current;
    if (el) olderAnchor.current = { height: el.scrollHeight, top: el.scrollTop };
    setOlderLoading(true);
    const before = messages[0].created_at;
    const result = await loadOlderMessages(conversationId, before);
    if (result.ok) {
      setHasMore(result.messages.length === MESSAGE_PAGE_SIZE);
      const older = result.messages.filter(
        (row) => !messages.some((m) => m.id === row.id),
      );
      setMessages((current) => [...older, ...current]);
    } else {
      olderAnchor.current = null;
      toast.error("Could not load earlier messages.");
    }
    setOlderLoading(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {reactingTo !== null ? (
        <button
          type="button"
          aria-label="Close reactions"
          className="fixed inset-0 z-10 cursor-default"
          onClick={() => setReactingTo(null)}
        />
      ) : null}
      <div
        ref={scrollRef}
        onScroll={(event) => {
          const el = event.currentTarget;
          setShowJump(
            el.scrollHeight - el.scrollTop - el.clientHeight > 200,
          );
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5">
          {hasMore ? (
            <button
              type="button"
              onClick={() => void loadOlder()}
              disabled={olderLoading}
              className="mx-auto mb-2 flex items-center gap-2 border border-line bg-card px-3.5 py-1.5 text-xs font-semibold text-stone transition-colors hover:text-ink disabled:opacity-60"
            >
              {olderLoading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              {olderLoading ? "Loading…" : "Load earlier messages"}
            </button>
          ) : (
            <p className="pb-2 text-center text-xs text-stone">Start of the conversation</p>
          )}

          {messages.map((m, index) => {
            if (m.kind === "system") {
              return (
                <p key={m.id} className="py-1 text-center text-xs text-stone">
                  {m.body}
                </p>
              );
            }
            const mine = m.sender_id === selfId;
            return (
              <div
                key={m.id}
                style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
                className={`group/msg rise-in flex ${mine ? "justify-end" : "justify-start"}`}
              >
                <div className="relative max-w-[80%]">
                  <div
                    className={`rounded-2xl px-3.5 py-2 ${
                      mine
                        ? "rounded-br-sm bg-crimson text-white"
                        : "rounded-bl-sm border border-line bg-card text-ink"
                    }`}
                  >
                    {m.deleted_at ? (
                      <p className="text-sm italic text-stone">Message removed</p>
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                        {m.body}
                      </p>
                    )}
                    <p
                      suppressHydrationWarning
                      className={`mono mt-1 text-right text-[10px] ${mine ? "text-white/70" : "text-stone"}`}
                    >
                      {messageClock(m.created_at)}
                    </p>
                  </div>

                  {/* Removed messages carry no reactions and invite none. */}
                  {m.deleted_at ? null : (
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-1 ${mine ? "justify-end" : ""}`}
                    >
                      {m.reactions.map((reaction) => {
                        const own = reaction.userIds.includes(selfId);
                        return (
                          <button
                            key={reaction.emoji}
                            type="button"
                            aria-pressed={own}
                            aria-label={`${reaction.emoji} reaction, ${reaction.count}${own ? ", reacted by you" : ""}`}
                            onClick={() => void toggleReaction(m.id, reaction.emoji)}
                            className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] transition-colors ${
                              own
                                ? "border-crimson/40 bg-crimson/10 text-crimson"
                                : mine
                                  ? "border-white/30 bg-white/10 text-white/90 hover:bg-white/20"
                                  : "border-line bg-card text-stone hover:text-ink"
                            }`}
                          >
                            <span aria-hidden>{reaction.emoji}</span>
                            <span className="font-semibold">{reaction.count}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        aria-label="Copy message"
                        onClick={() => void copyMessage(m)}
                        className={`flex size-6 items-center justify-center border transition-colors ${
                          mine
                            ? "border-white/30 bg-white/10 text-white/80 hover:bg-white/20"
                            : "border-line bg-card text-stone hover:text-ink"
                        } opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 sm:group-focus-within/msg:opacity-100`}
                      >
                        {copiedId === m.id ? (
                          <Check className="size-3.5 text-moss" aria-hidden />
                        ) : (
                          <Copy className="size-3.5" aria-hidden />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Add a reaction"
                        onClick={() =>
                          setReactingTo((current) =>
                            current === m.id ? null : m.id,
                          )
                        }
                        className={`flex size-6 items-center justify-center border transition-colors ${
                          mine
                            ? "border-white/30 bg-white/10 text-white/80 hover:bg-white/20"
                            : "border-line bg-card text-stone hover:text-ink"
                        } opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 sm:group-focus-within/msg:opacity-100`}
                      >
                        <SmilePlus className="size-3.5" aria-hidden />
                      </button>
                      {mine ? (
                        <button
                          type="button"
                          aria-label={
                            armedDelete === m.id
                              ? "Confirm delete message"
                              : "Delete message"
                          }
                          onClick={() => void removeMessage(m)}
                          className={`flex size-6 items-center justify-center border transition-colors ${
                            armedDelete === m.id
                              ? "border-white bg-crimson text-white"
                              : "border-white/30 bg-white/10 text-white/80 hover:bg-white/20"
                          } opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 sm:group-focus-within/msg:opacity-100`}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  )}

                  {reactingTo === m.id ? (
                    <div
                      className={`absolute bottom-full z-20 mb-1 flex gap-0.5 border border-line-strong bg-card p-1 ${
                        mine ? "right-0" : "left-0"
                      }`}
                    >
                      {QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={`React with ${emoji}`}
                          onClick={() => void toggleReaction(m.id, emoji)}
                          className="flex size-8 items-center justify-center text-lg transition-colors hover:bg-wall"
                        >
                          <span aria-hidden>{emoji}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendDraft();
        }}
        className="relative border-t border-line bg-card px-3 py-3"
      >
        {showJump ? (
          <button
            type="button"
            onClick={() => {
              const el = scrollRef.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
              setShowJump(false);
            }}
            className="absolute -top-10 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 border border-line-strong bg-card px-3 py-1.5 text-xs font-semibold text-ink shadow transition-colors hover:border-amber hover:text-crimson"
          >
            <ArrowDown className="size-3.5" aria-hidden />
            Jump to latest
          </button>
        ) : null}
        <p
          role="status"
          className="mx-auto mb-2 flex h-4 max-w-2xl items-center gap-1.5 text-xs text-stone"
        >
          {peerTyping ? (
            <>
              <span
                className="inline-block size-1.5 animate-pulse rounded-full bg-ink"
                aria-hidden
              />
              {peer.fullName || peer.username} is typing…
            </>
          ) : peerOnline ? (
            <>
              <span className="inline-block size-1.5 rounded-full bg-moss" aria-hidden />
              {peer.fullName || peer.username} is online
            </>
          ) : null}
        </p>
        <div className="mx-auto flex max-w-2xl items-end gap-2">
          <textarea
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setTyping.current(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendDraft();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={`Message ${peer.fullName || peer.username}…`}
            aria-label="Message"
            className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border border-line-strong bg-paper px-4 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-stone focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
          />
          <button
            type="submit"
            disabled={sending || draft.trim().length === 0}
            aria-label="Send message"
            className="flex size-10 shrink-0 items-center justify-center bg-crimson text-white transition-all hover:opacity-90 active:scale-95 disabled:opacity-40"
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <SendHorizonal className="size-4" aria-hidden />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
