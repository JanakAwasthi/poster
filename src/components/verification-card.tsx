"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Clock3, Loader2, Send, XCircle } from "lucide-react";
import { toast } from "sonner";

import { requestVerification } from "@/lib/actions/verification";
import { relativeTime } from "@/lib/format";

type RequestState = {
  id: string;
  status: string;
  note: string;
  reviewNote: string | null;
  createdAt: string;
};

type Props = {
  isVerified: boolean;
  request: RequestState | null;
};

const NOTE_MIN = 20;
const NOTE_MAX = 1000;

const ERROR_MESSAGES: Record<string, string> = {
  note_too_short: `Tell us a bit more — at least ${NOTE_MIN} characters.`,
  note_too_long: `Keep it under ${NOTE_MAX} characters.`,
  pending_exists: "You already have a request in review.",
  already_verified: "You're already verified.",
  forbidden: "Sign in to request verification.",
  not_found: "Something went wrong. Try again.",
  error: "Something went wrong. Try again.",
};

export function VerificationCard({ isVerified, request }: Props) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const trimmed = note.trim();
  const pending = !isVerified && request?.status === "pending";
  const rejected = !isVerified && request?.status === "rejected";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || trimmed.length < NOTE_MIN) return;
    setBusy(true);
    const result = await requestVerification(trimmed);
    if (result.ok) {
      toast.success("Request sent — the moderation desk will review it.");
      setNote("");
      router.refresh();
    } else {
      toast.error(ERROR_MESSAGES[result.error] ?? "Something went wrong. Try again.");
    }
    setBusy(false);
  }

  if (isVerified) {
    return (
      <section className="notice mt-5 space-y-4 p-6 sm:p-7">
        <header>
          <h2 className="font-display text-xl text-ink">Verification</h2>
          <p className="mt-1 text-sm text-ink-soft">
            The verified contributor badge on your name.
          </p>
        </header>
        <div className="flex items-start gap-3 rounded-md border border-line bg-wall/40 p-4">
          <BadgeCheck className="mt-0.5 size-5 shrink-0 text-crimson" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-ink">Verified contributor</p>
            <p className="mt-1 text-sm text-stone">
              Your account carries the verified badge everywhere it appears —
              posts, comments, and messages.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (pending && request) {
    return (
      <section className="notice mt-5 space-y-4 p-6 sm:p-7">
        <header>
          <h2 className="font-display text-xl text-ink">Verification</h2>
          <p className="mt-1 text-sm text-ink-soft">
            The verified contributor badge on your name.
          </p>
        </header>
        <div className="flex items-start gap-3 rounded-md border border-line bg-wall/40 p-4">
          <Clock3 className="mt-0.5 size-5 shrink-0 text-stone" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-ink">Request in review</p>
            <p className="mt-1 text-sm text-stone">
              Staff are looking it over — you&apos;ll get an email either way.
              Submitted {relativeTime(request.createdAt)}.
            </p>
          </div>
        </div>
        <p className="rounded-md border border-line p-3 text-sm text-ink-soft">
          {request.note}
        </p>
      </section>
    );
  }

  return (
    <section className="notice mt-5 space-y-4 p-6 sm:p-7">
      <header>
        <h2 className="font-display text-xl text-ink">Verification</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Ask for the verified contributor badge — staff review every request.
        </p>
      </header>

      {rejected && request ? (
        <div className="flex items-start gap-3 rounded-md border border-crimson/30 bg-crimson/5 p-4">
          <XCircle className="mt-0.5 size-5 shrink-0 text-crimson" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-ink">
              Last request wasn&apos;t approved
            </p>
            {request.reviewNote ? (
              <p className="mt-1 text-sm text-stone">Staff note: {request.reviewNote}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="verification-note" className="eyebrow block">
          Why you
        </label>
        <textarea
          id="verification-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={5}
          maxLength={NOTE_MAX}
          placeholder="Your work, your organization, links that back it up — at least 20 characters."
          className="w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="mono text-xs text-stone">
            {trimmed.length} / {NOTE_MAX}
          </span>
          <button
            type="submit"
            disabled={busy || trimmed.length < NOTE_MIN}
            className="btn btn-primary"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Send className="size-4" aria-hidden />
            )}
            Request verification
          </button>
        </div>
      </form>
    </section>
  );
}
