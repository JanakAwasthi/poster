import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { requireAuth } from "@/lib/auth";
import { attachReactions, MESSAGE_PAGE_SIZE, type MessageReactionRow, type MessageRowView } from "@/lib/messages";
import { ConversationView, type ConversationPeer } from "@/components/conversation-view";

type ConversationRow = {
  id: string;
  user_a: string;
  user_b: string;
  subject_poster_id: string | null;
};

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireAuth();
  if (!session.userId) return notFound();

  const { supabase, userId } = session;

  // RLS on `conversations` only exposes rows where we are user_a/user_b —
  // a non-member gets null here and lands on the 404.
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, user_a, user_b, subject_poster_id")
    .eq("id", id)
    .maybeSingle();

  if (!conversation) return notFound();
  const row = conversation as ConversationRow;

  const otherId = row.user_a === userId ? row.user_b : row.user_a;

  const [profileRes, messagesRes, subjectRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, full_name, avatar_url, is_verified")
      .eq("id", otherId)
      .maybeSingle(),
    supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, kind, edited_at, deleted_at, created_at")
      .eq("conversation_id", row.id)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_PAGE_SIZE),
    row.subject_poster_id
      ? supabase.from("posters").select("id, title").eq("id", row.subject_poster_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // Server-side mark-read: the unread badge in the shell recomputes on the
  // next navigation, no client effect needed for lint-sensitive setState.
  await supabase.rpc("mark_conversation_read", { p_conversation: row.id });

  const fetched = (messagesRes.data ?? []) as MessageRowView[];

  // Reactions ride along: one `message_id in (...)` query over the page we
  // just fetched, grouped onto the rows before the client ever sees them.
  let reactionRows: MessageReactionRow[] = [];
  if (fetched.length > 0) {
    const { data: reactionsData } = await supabase
      .from("message_reactions")
      .select("message_id, user_id, emoji")
      .in("message_id", fetched.map((m) => m.id));
    reactionRows = (reactionsData ?? []) as MessageReactionRow[];
  }
  const messages = attachReactions([...fetched].reverse(), reactionRows);

  const profile = profileRes.data as { id: string; username: string; full_name: string | null; avatar_url: string | null; is_verified: boolean } | null;
  const peer: ConversationPeer = {
    id: otherId,
    username: profile?.username ?? "member",
    fullName: profile?.full_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
    isVerified: profile?.is_verified ?? false,
  };

  const subject = subjectRes.data
    ? { id: (subjectRes.data as { id: string }).id, title: (subjectRes.data as { title: string }).title }
    : null;

  return (
    <div className="flex h-[calc(100dvh-4rem)] flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-card px-4 py-3">
        <Link
          href="/messages"
          className="flex size-9 items-center justify-center text-stone transition-colors hover:bg-wall hover:text-ink"
          aria-label="Back to messages"
        >
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <span className="flex size-9 items-center justify-center rounded-full bg-wall text-sm font-bold text-stone">
          {(peer.fullName || peer.username).charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">
            {peer.fullName || peer.username}
          </p>
          {subject ? (
            <Link href={`/poster/${subject.id}`} className="truncate text-xs text-crimson hover:underline">
              Re: {subject.title}
            </Link>
          ) : (
            <p className="text-xs text-stone">@{peer.username}</p>
          )}
        </div>
      </header>
      <ConversationView
        conversationId={row.id}
        selfId={userId}
        peer={peer}
        initialMessages={messages}
        initialHasMore={fetched.length === MESSAGE_PAGE_SIZE}
      />
    </div>
  );
}
