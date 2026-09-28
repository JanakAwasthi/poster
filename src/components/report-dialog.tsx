"use client";

import { Flag, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { submitReport } from "@/lib/actions/reports";
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  reasonLabel,
  type ReportReason,
  type ReportTargetType,
} from "@/lib/reports";

type Props = {
  targetType: ReportTargetType;
  targetId: string;
  /** Heading fragment: "this notice" for a poster, a name for a member/comment. */
  label: string;
  className?: string;
  /** Trigger content; defaults to a flag icon + "Report". */
  children?: ReactNode;
};

function reportErrorLabel(error: string): string {
  if (error === "auth") return "Log in to send a report";
  if (error === "self") return "You can't report your own content";
  if (error === "already_reported")
    return "You already reported this — thanks, it's in the queue";
  if (error === "rate_limited")
    return "You've sent a few reports recently — try again later";
  if (error === "not_found") return "That no longer exists";
  if (error === "bad_input") return "Check the form and try again";
  return "Could not send the report";
}

/**
 * Flag button + modal. The overlay portals to `document.body` because the
 * notice article keeps a transform after its paste animation, and a
 * transformed ancestor would trap a `fixed` overlay inside the article.
 * Nothing here posts directly: `submitReport` owns all validation and the
 * database keeps the audit trail (rate limit, unique report, self-report).
 */
export function ReportButton({ targetType, targetId, label, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function submit() {
    if (busy || reason === "") return;
    setBusy(true);
    const result = await submitReport({
      targetType,
      targetId,
      reason,
      details: details.trim(),
    });
    setBusy(false);

    if (!result.ok) {
      toast.error(reportErrorLabel(result.error));
      return;
    }
    toast.success("Report sent — our team will review it");
    setOpen(false);
    setReason("");
    setDetails("");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "inline-flex items-center gap-1.5 transition-colors hover:text-crimson"}
      >
        {children ?? (
          <>
            <Flag className="h-3.5 w-3.5" aria-hidden />
            Report
          </>
        )}
      </button>

      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-[1200] grid place-items-center bg-ink/45 p-4"
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div
                className="notice w-full max-w-md space-y-4 p-5"
                role="dialog"
                aria-modal="true"
                aria-label={`Report ${label}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Report</p>
                    <h2 className="mt-1 font-display text-xl">{label}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="text-stone transition-colors hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="text-sm text-ink-soft">
                  A moderator reviews every report — nothing is removed
                  automatically.
                </p>

                <label className="block space-y-1.5">
                  <span className="mono text-xs text-stone">Reason</span>
                  <select
                    value={reason}
                    onChange={(event) => setReason(event.target.value as ReportReason | "")}
                    className="w-full rounded-md border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none focus:border-ink"
                  >
                    <option value="">Choose a reason…</option>
                    {REPORT_REASONS.map((value) => (
                      <option key={value} value={value}>
                        {reasonLabel(value)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="mono text-xs text-stone">Details (optional)</span>
                  <textarea
                    value={details}
                    onChange={(event) => setDetails(event.target.value)}
                    maxLength={REPORT_DETAILS_MAX}
                    rows={3}
                    placeholder="Anything a moderator should know…"
                    className="w-full resize-y rounded-md border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-stone focus:border-ink"
                  />
                </label>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="btn btn-ghost !min-h-9 !px-4 !text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy || reason === ""}
                    className="btn btn-primary !min-h-9 !px-4 !text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? "Sending…" : "Send report"}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
