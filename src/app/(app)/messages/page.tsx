import Link from "next/link";
import { ArrowRight, MessageSquare } from "lucide-react";

import { requireAuth } from "@/lib/auth";
import { messageExcerpt, type MessageView } from "@/lib/messages";
import { relativeTime } from "@/lib/format";

type ConversationRow = {
  id: string;
  user_a: string;
  user_b: string;
  subject_poster_id: string | null;
  last_message_at: string | null;
  created_at: string;
};

type ParticipantRow = {
  conversation_id: string;
  unread_count: number;
};

type ProfileBrief = {
  id: string;
  username: string;
  full_name: string | null;
  is_verified: boolean;
};

export default async function MessagesPage() {
  const session = await requireAuth();
  const { supabase, userId } = session;

  const { data } = await supabase
    .from("conversations")
    .select("id, user_a, user_b, subject_poster_id, last_message_at, created_at")
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(40);

  const conversations = (data ?? []) as ConversationRow[];

  if (conversations.length === 0) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <MessagesHeader />
        <div className="notice flex flex-col items-center gap-3 py-10 text-center">
          <MessageSquare className="size-8 text-stone" aria-hidden />
          <p className="text-base font-semibold text-ink">No conversations yet</p>
          <p className="max-w-sm text-sm text-stone">
            Open any poster and tap Message to start a chat with its creator.
          </p>
        </div>
      </main>
    );
  }

  const otherIds = conversations.map((row) => (row.user_a === userId ? row.user_b : row.user_a));
  const conversationIds = conversations.map((row) => row.id);
  const subjectIds = conversations
    .map((row) => row.subject_poster_id)
    .filter((id): id is string => Boolean(id));

  const [participantsRes, profilesRes, previewsRes, subjectsRes] = await Promise.all([
    supabase
      .from("conversation_participants")
      .select("conversation_id, unread_count")
      .eq("user_id", userId)
      .in("conversation_id", conversationIds),
    supabase
      .from("profiles")
      .select("id, username, full_name, is_verified")
      .in("id", otherIds),
    supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, kind, edited_at, deleted_at, created_at")
      .in("conversation_id", conversationIds)
      .order("created_at", { ascending: false })
      .limit(400),
    subjectIds.length > 0
      ? supabase.from("posters").select("id, title").in("id", subjectIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);

  const unread = new Map<string, number>();
  for (const row of (participantsRes.data ?? []) as ParticipantRow[]) {
    unread.set(row.conversation_id, row.unread_count);
  }

  const profiles = new Map<string, ProfileBrief>();
  for (const row of (profilesRes.data ?? []) as ProfileBrief[]) {
    profiles.set(row.id, row);
  }

  const subjects = new Map<string, string>();
  for (const row of (subjectsRes.data ?? []) as { id: string; title: string }[]) {
    subjects.set(row.id, row.title);
  }

  // Newest-first stream — first row per conversation is its latest message.
  const latest = new Map<string, MessageView>();
  for (const row of (previewsRes.data ?? []) as MessageView[]) {
    if (!latest.has(row.conversation_id)) latest.set(row.conversation_id, row);
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <MessagesHeader />
      {/* The same sheet as Notifications: flush rows in a hairline frame. */}
      <ul className="notice divide-y divide-line overflow-hidden !p-0">
        {conversations.map((row, index) => {
          const other = profiles.get(row.user_a === userId ? row.user_b : row.user_a);
          const preview = latest.get(row.id);
          const count = unread.get(row.id) ?? 0;
          const subjectTitle = row.subject_poster_id
            ? subjects.get(row.subject_poster_id)
            : undefined;

          return (
            <li
              key={row.id}
              className="rise-in"
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <Link
                href={`/messages/${row.id}`}
                className={`group flex items-start gap-3 px-4 py-4 transition-colors hover:bg-wall/70 ${
                  count > 0 ? "bg-marigold/10" : ""
                }`}
              >
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-line-strong bg-wall text-sm font-semibold text-stone">
                  {(other?.full_name || other?.username || "?").charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-ink">
                      {other?.full_name || other?.username || "Unknown member"}
                    </span>
                    {other?.is_verified ? (
                      <span className="stamp !py-0 !text-[9px]" aria-label="Verified contributor">
                        VERIFIED
                      </span>
                    ) : null}
                    <span className="mono ml-auto shrink-0 text-xs text-stone">
                      {relativeTime(row.last_message_at ?? preview?.created_at ?? row.created_at)}
                    </span>
                  </span>
                  {subjectTitle ? (
                    <span className="mt-0.5 block truncate text-xs text-crimson">
                      Re: {subjectTitle}
                    </span>
                  ) : null}
                  <span className="mt-1 flex items-center gap-2">
                    <span className="line-clamp-1 min-w-0 flex-1 text-sm text-stone">
                      {preview ? messageExcerpt(preview) : "No messages yet"}
                    </span>
                    {count > 0 ? (
                      <span className="mono flex h-5 min-w-5 shrink-0 items-center justify-center bg-crimson px-1 text-[10px] font-bold text-white">
                        {count > 9 ? "9+" : count}
                      </span>
                    ) : null}
                  </span>
                </span>
                <ArrowRight
                  className="mt-3 size-4 shrink-0 text-stone opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                  aria-hidden
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function MessagesHeader() {
  return (
    <header className="mb-6">
      <p className="eyebrow mb-2">Notes between neighbours · सन्देश</p>
      <h1 className="font-display text-3xl sm:text-4xl">Messages</h1>
      <p className="mt-2 text-ink-soft">Direct conversations with members.</p>
    </header>
  );
}
