"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";

import { openConversation } from "@/lib/actions/messages";

type Props = {
  /** The other member's profile id. */
  targetId: string;
  /** Anchor the conversation to the notice being read, when there is one. */
  posterId?: string | null;
  /** Auth state of the viewer — signed-out visitors are sent to log in. */
  signedIn: boolean;
  /** Full-width slab for the notice page, inline button everywhere else. */
  block?: boolean;
};

function failLabel(error: string): string {
  if (error === "auth") return "Log in to send messages";
  if (error === "blocked") return "You cannot message this person";
  if (error === "messages_disabled")
    return "This person is not accepting messages";
  if (error === "self") return "That is your own notice";
  if (error === "not_found") return "That account is not available";
  if (error === "bad_id") return "That notice is not available";
  return "Could not start a conversation";
}

/**
 * Entry point to a 1:1 conversation. Opens (or reuses) the thread through
 * the `get_or_create_conversation` RPC and drops the reader straight into
 * `/messages/{id}` — the same path the inbox empty state promises.
 */
export function MessageButton({
  targetId,
  posterId,
  signedIn,
  block = false,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return (
      <Link
        href="/login"
        className={block ? "btn btn-ghost w-full justify-center" : "btn btn-ghost"}
      >
        <MessageSquare aria-hidden className="h-4 w-4" />
        Message
      </Link>
    );
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await openConversation(targetId, posterId);
      if (!result.ok) {
        toast.error(failLabel(result.error));
        return;
      }
      router.push(`/messages/${result.conversationId}`);
    } catch {
      toast.error("Could not start a conversation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={busy}
      className={
        block ? "btn btn-primary w-full justify-center" : "btn btn-primary"
      }
    >
      {busy ? (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
      ) : (
        <MessageSquare aria-hidden className="h-4 w-4" />
      )}
      Message
    </button>
  );
}
