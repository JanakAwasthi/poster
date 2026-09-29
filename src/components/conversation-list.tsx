"use client";

import { ArrowRight, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { deleteConversation } from "@/lib/actions/messages";

export type ConversationListItem = {
  id: string;
  name: string;
  username: string | null;
  initial: string;
  isVerified: boolean;
  subjectTitle: string | null;
  preview: string;
  time: string;
  unread: number;
};

function deleteLabel(error: string): string {
  if (error === "auth") return "Log in to do that";
  if (error === "not_found") return "That conversation is no longer there";
  return "Could not delete the conversation";
}

export function ConversationList({ rows }: { rows: ConversationListItem[] }) {
  const [items, setItems] = useState(rows);
  const [query, setQuery] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const term = query.trim().toLowerCase();
  const visible = term
    ? items.filter(
        (row) =>
          row.name.toLowerCase().includes(term) ||
          (row.username?.toLowerCase().includes(term) ?? false),
      )
    : items;

  async function handleDelete(row: ConversationListItem) {
    if (deletingId) return;
    if (confirmingId !== row.id) {
      setConfirmingId(row.id);
      return;
    }

    setDeletingId(row.id);
    const result = await deleteConversation(row.id);
    setDeletingId(null);
    setConfirmingId(null);

    if (!result.ok) {
      toast.error(deleteLabel(result.error));
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== row.id));
    toast.success("Conversation deleted");
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name"
          aria-label="Search conversations by name"
          className="w-full rounded-md border border-line-strong bg-card py-2.5 pl-9 pr-3.5 text-base text-ink outline-none transition-colors placeholder:text-stone focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
        />
      </div>

      {visible.length === 0 ? (
        <div className="notice flex flex-col items-center gap-3 py-10 text-center">
          <Search className="size-8 text-stone" aria-hidden />
          <p className="text-base font-semibold text-ink">No matches</p>
          <p className="max-w-sm text-sm text-stone">
            {items.length === 0
              ? "Every conversation has been deleted."
              : `Nobody in your conversations is named "${query.trim()}".`}
          </p>
        </div>
      ) : (
        <ul className="notice divide-y divide-line overflow-hidden !p-0">
          {visible.map((row, index) => (
            <li
              key={row.id}
              className="rise-in"
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <div
                className={`group flex items-start gap-3 px-4 py-4 transition-colors hover:bg-wall/70 ${
                  row.unread > 0 ? "bg-marigold/10" : ""
                }`}
              >
                <Link
                  href={`/messages/${row.id}`}
                  className="flex min-w-0 flex-1 items-start gap-3"
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-line-strong bg-wall text-sm font-semibold text-stone">
                    {row.initial}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-ink">
                        {row.name}
                      </span>
                      {row.isVerified ? (
                        <span
                          className="stamp !py-0 !text-[9px]"
                          aria-label="Verified contributor"
                        >
                          VERIFIED
                        </span>
                      ) : null}
                      <span className="mono ml-auto shrink-0 text-xs text-stone">
                        {row.time}
                      </span>
                    </span>
                    {row.subjectTitle ? (
                      <span className="mt-0.5 block truncate text-xs text-crimson">
                        Re: {row.subjectTitle}
                      </span>
                    ) : null}
                    <span className="mt-1 flex items-center gap-2">
                      <span className="line-clamp-1 min-w-0 flex-1 text-sm text-stone">
                        {row.preview}
                      </span>
                      {row.unread > 0 ? (
                        <span className="mono flex h-5 min-w-5 shrink-0 items-center justify-center bg-crimson px-1 text-[10px] font-bold text-white">
                          {row.unread > 9 ? "9+" : row.unread}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <ArrowRight
                    className="mt-3 size-4 shrink-0 text-stone opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                    aria-hidden
                  />
                </Link>
                <button
                  type="button"
                  onClick={() => void handleDelete(row)}
                  disabled={deletingId !== null}
                  aria-label={
                    confirmingId === row.id
                      ? "Confirm delete conversation"
                      : "Delete conversation"
                  }
                  className={`btn btn-ghost mt-2 shrink-0 !px-2 !py-1 text-xs ${
                    confirmingId === row.id ? "!text-crimson" : ""
                  }`}
                >
                  {confirmingId === row.id ? (
                    "Confirm delete"
                  ) : (
                    <Trash2 className="size-3.5" aria-hidden />
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
