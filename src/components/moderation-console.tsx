"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Eye, EyeOff, FileText, Gavel, Loader2, Newspaper, RotateCcw, ShieldAlert, Trash2, X } from "lucide-react";

import {
  resolveReport,
  reviewApplication,
  setPosterModeration,
} from "@/lib/actions/moderation";
import { relativeTime } from "@/lib/format";

export type ReportTargetView =
  | { type: "poster"; id: string; title: string; status: string }
  | { type: "comment"; id: string; posterId: string; excerpt: string }
  | { type: "user"; id: string; username: string; fullName: string | null }
  | { type: "missing" };

export type ReportView = {
  id: string;
  reason: string;
  details: string | null;
  weight: number;
  status: string;
  createdAt: string;
  reporter: { username: string | null; fullName: string | null } | null;
  target: ReportTargetView;
};

export type ApplicationView = {
  id: string;
  fullName: string;
  phone: string;
  city: string;
  municipality: string;
  organization: string | null;
  occupation: string | null;
  reason: string;
  publicInfo: string | null;
  createdAt: string;
  username: string | null;
};

export type AuditView = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
  moderator: string | null;
};

export type PostView = {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  creator: string | null;
};

const ACTION_MESSAGES: Record<string, string> = {
  forbidden: "Staff access required.",
  already_handled: "Already handled — refresh the queue.",
  not_found: "That item has left the queue.",
  note_too_long: "Keep the note under 500 characters.",
  bad_id: "Invalid item.",
  rate_limited: "Slow down — try again shortly.",
  error: "Something went wrong. Try again.",
};

function reportError(error: string): string {
  return ACTION_MESSAGES[error] ?? "Something went wrong. Try again.";
}

type Props = {
  reports: ReportView[];
  applications: ApplicationView[];
  actions: AuditView[];
  posts: PostView[];
};

export function ModerationConsole({ reports, applications, actions, posts }: Props) {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="size-4 text-crimson" aria-hidden />
          <h2 className="eyebrow !mb-0">Pending applications · {applications.length}</h2>
        </div>
        {applications.length === 0 ? (
          <p className="notice py-6 text-center text-sm text-stone">No applications waiting.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {applications.map((application) => (
              <ApplicationCard key={application.id} application={application} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-crimson" aria-hidden />
          <h2 className="eyebrow !mb-0">Open reports · {reports.length}</h2>
        </div>
        {reports.length === 0 ? (
          <p className="notice py-6 text-center text-sm text-stone">Report queue is clear.</p>
        ) : (
          <div className="space-y-4">
            {reports.map((report) => (
              <ReportCard key={report.id} report={report} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Newspaper className="size-4 text-crimson" aria-hidden />
          <h2 className="eyebrow !mb-0">Recent posts · {posts.length}</h2>
        </div>
        <div className="notice p-0">
          {posts.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-stone">No posts yet.</p>
          ) : (
            <ul>
              {posts.map((post) => (
                <PostRow key={post.id} post={post} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Gavel className="size-4 text-crimson" aria-hidden />
          <h2 className="eyebrow !mb-0">Recent actions</h2>
        </div>
        <div className="notice p-0">
          {actions.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-stone">No moderation actions yet.</p>
          ) : (
            <ul>
              {actions.map((action) => (
                <li
                  key={action.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
                >
                  <span className="mono text-xs font-semibold text-ink">
                    {action.action.replace(/_/g, " ")}
                  </span>
                  <span className="text-xs text-stone">
                    {action.moderator ? `@${action.moderator}` : "staff"}
                  </span>
                  {action.targetType === "poster" ? (
                    <Link
                      href={`/poster/${action.targetId}`}
                      className="text-xs text-ink underline hover:no-underline"
                    >
                      view poster
                    </Link>
                  ) : null}
                  {action.reason ? (
                    <span className="line-clamp-1 text-xs text-stone">“{action.reason}”</span>
                  ) : null}
                  <span className="ml-auto text-xs text-stone">
                    {relativeTime(action.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function PostRow({ post }: { post: PostView }) {
  const router = useRouter();
  const [busy, setBusy] = useState<null | "hidden" | "active">(null);

  async function moderate(next: "hidden" | "active") {
    if (busy) return;
    setBusy(next);
    const result = await setPosterModeration(post.id, next);
    if (result.ok) {
      toast.success(next === "hidden" ? "Poster hidden" : "Poster restored");
      router.refresh();
    } else {
      toast.error(reportError(result.error));
    }
    setBusy(null);
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3 last:border-b-0">
      <Link
        href={`/poster/${post.id}`}
        className="max-w-full min-w-0 truncate text-sm font-semibold text-ink hover:underline sm:max-w-[24rem]"
      >
        {post.title}
      </Link>
      <span className="chip">{post.status}</span>
      <span className="text-xs text-stone">
        {post.creator ? `@${post.creator}` : "member"}
      </span>
      <span className="ml-auto text-xs text-stone">
        {relativeTime(post.createdAt)}
      </span>
      {post.status === "active" ? (
        <button
          type="button"
          onClick={() => void moderate("hidden")}
          disabled={busy !== null}
          className="btn btn-ghost !px-2 !py-1 text-xs"
        >
          {busy === "hidden" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <EyeOff className="size-3.5" aria-hidden />
          )}
          Hide
        </button>
      ) : null}
      {post.status === "hidden" ? (
        <button
          type="button"
          onClick={() => void moderate("active")}
          disabled={busy !== null}
          className="btn btn-ghost !px-2 !py-1 text-xs"
        >
          {busy === "active" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Eye className="size-3.5" aria-hidden />
          )}
          Restore
        </button>
      ) : null}
    </li>
  );
}

function ApplicationCard({ application }: { application: ApplicationView }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "approved" | "rejected">(null);

  async function decide(decision: "approved" | "rejected") {
    if (busy) return;
    setBusy(decision);
    const result = await reviewApplication(application.id, decision, note.trim() || undefined);
    if (result.ok) {
      toast.success(
        decision === "approved"
          ? `${application.fullName} can post now`
          : "Application rejected",
      );
      router.refresh();
    } else {
      toast.error(reportError(result.error));
    }
    setBusy(null);
  }

  return (
    <article className="notice space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold text-ink">{application.fullName}</p>
          <p className="text-xs text-stone">
            {application.username ? `@${application.username} · ` : ""}
            {application.city}, {application.municipality}
          </p>
        </div>
        <span className="text-xs text-stone">{relativeTime(application.createdAt)}</span>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {application.organization ? (
          <div>
            <dt className="eyebrow !text-[10px]">Organization</dt>
            <dd className="text-ink">{application.organization}</dd>
          </div>
        ) : null}
        {application.occupation ? (
          <div>
            <dt className="eyebrow !text-[10px]">Occupation</dt>
            <dd className="text-ink">{application.occupation}</dd>
          </div>
        ) : null}
        <div>
          <dt className="eyebrow !text-[10px]">Phone</dt>
          <dd className="mono text-ink">{application.phone}</dd>
        </div>
      </dl>

      <div className="space-y-2 text-sm">
        <p className="text-stone">{application.reason}</p>
        {application.publicInfo ? (
          <p className="rounded-md border border-line bg-wall/40 p-3 text-stone">
            {application.publicInfo}
          </p>
        ) : null}
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          placeholder="Internal note (optional)"
          aria-label="Review note"
          className={INPUT_CLASS}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void decide("approved")}
            disabled={busy !== null}
            className="btn btn-primary flex-1"
          >
            {busy === "approved" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            Approve
          </button>
          <button
            type="button"
            onClick={() => void decide("rejected")}
            disabled={busy !== null}
            className="btn btn-ghost flex-1 text-crimson"
          >
            {busy === "rejected" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <X className="size-4" aria-hidden />
            )}
            Reject
          </button>
        </div>
      </div>
    </article>
  );
}

function ReportCard({ report }: { report: ReportView }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function closeReport(outcome: "actioned" | "dismissed") {
    if (busy) return;
    setBusy(outcome);
    const result = await resolveReport(report.id, outcome, note.trim() || undefined);
    if (result.ok) {
      toast.success(outcome === "actioned" ? "Report actioned" : "Report dismissed");
      router.refresh();
    } else {
      toast.error(reportError(result.error));
    }
    setBusy(null);
  }

  async function moderatePoster(next: "hidden" | "active" | "removed") {
    if (busy || report.target.type !== "poster") return;
    setBusy(`poster:${next}`);
    const result = await setPosterModeration(report.target.id, next, note.trim() || undefined);
    if (result.ok) {
      toast.success(
        next === "hidden" ? "Poster hidden" : next === "active" ? "Poster restored" : "Poster removed",
      );
      router.refresh();
    } else {
      toast.error(reportError(result.error));
    }
    setBusy(null);
  }

  const poster = report.target.type === "poster" ? report.target : null;

  return (
    <article className="notice space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <span className="chip !border-crimson/40 !text-crimson">
          {report.reason.replace(/_/g, " ")}
        </span>
        <span className="mono text-xs text-stone">score {report.weight.toFixed(2)}</span>
        {report.status !== "open" ? <span className="chip">{report.status}</span> : null}
        <span className="ml-auto text-xs text-stone">{relativeTime(report.createdAt)}</span>
      </header>

      <div className="space-y-2 text-sm">
        <p className="text-stone">
          Reported by{" "}
          <span className="font-semibold text-ink">
            {report.reporter
              ? report.reporter.fullName ||
                (report.reporter.username ? `@${report.reporter.username}` : "unknown member")
              : "unknown member"}
          </span>
        </p>
        {report.details ? <p className="text-ink">{report.details}</p> : null}

        <div className="rounded-md border border-line bg-wall/40 p-3">
          <p className="eyebrow !text-[10px]">Target · {report.target.type}</p>
          {report.target.type === "poster" ? (
            <p className="mt-1 text-sm text-ink">
              <Link href={`/poster/${report.target.id}`} className="font-semibold hover:underline">
                {report.target.title}
              </Link>{" "}
              <span className="text-xs text-stone">({report.target.status})</span>
            </p>
          ) : report.target.type === "comment" ? (
            <p className="mt-1 text-sm text-ink">
              “{report.target.excerpt}”{" "}
              <Link
                href={`/poster/${report.target.posterId}`}
                    className="text-xs text-ink underline hover:no-underline"
              >
                open thread
              </Link>
            </p>
          ) : report.target.type === "user" ? (
            <p className="mt-1 text-sm text-ink">
              {report.target.fullName || `@${report.target.username}`}
            </p>
          ) : (
            <p className="mt-1 text-sm text-stone">Target no longer available.</p>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          placeholder="Resolution note (optional)"
          aria-label="Resolution note"
          className={INPUT_CLASS}
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void closeReport("actioned")}
            disabled={busy !== null}
            className="btn btn-primary"
          >
            {busy === "actioned" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Gavel className="size-4" aria-hidden />
            )}
            Actioned
          </button>
          <button
            type="button"
            onClick={() => void closeReport("dismissed")}
            disabled={busy !== null}
            className="btn btn-ghost"
          >
            {busy === "dismissed" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <X className="size-4" aria-hidden />
            )}
            Dismiss
          </button>
          {poster ? (
            <>
              {poster.status === "active" ? (
                <button
                  type="button"
                  onClick={() => void moderatePoster("hidden")}
                  disabled={busy !== null}
                  className="btn btn-ghost"
                >
                  {busy === "poster:hidden" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <EyeOff className="size-4" aria-hidden />
                  )}
                  Hide poster
                </button>
              ) : null}
              {poster.status === "hidden" ? (
                <button
                  type="button"
                  onClick={() => void moderatePoster("active")}
                  disabled={busy !== null}
                  className="btn btn-ghost"
                >
                  {busy === "poster:active" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <RotateCcw className="size-4" aria-hidden />
                  )}
                  Restore
                </button>
              ) : null}
              {poster.status !== "removed" ? (
                <button
                  type="button"
                  onClick={() => void moderatePoster("removed")}
                  disabled={busy !== null}
                  className="btn btn-ghost !text-crimson"
                >
                  {busy === "poster:removed" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="size-4" aria-hidden />
                  )}
                  Remove
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}

const INPUT_CLASS =
  "w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30";
