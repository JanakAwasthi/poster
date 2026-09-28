"use server";

import { z } from "zod";

import { fail, isUuid, requireAuth, type ActionResult, type AuthSession } from "@/lib/auth";
import { brandHtml, emailForUser, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

const noteSchema = z.string().trim().max(500, "Keep the note under 500 characters.");

type StaffContext = { session: AuthSession; moderatorId: string };

/**
 * Every moderation action runs through this gate. RLS independently enforces
 * `is_staff()` on the writes themselves — this just fails fast with a clean
 * error instead of a Postgres 42501.
 */
async function requireStaff(): Promise<StaffContext | null> {
  const session = await requireAuth();
  const role = session.profile?.role;
  if (role !== "moderator" && role !== "admin") return null;
  return { session, moderatorId: session.userId };
}

type AuditEntry = {
  action: string;
  target_type: string;
  target_id: string;
  reason?: string | null;
  metadata?: Json;
};

/**
 * `moderation_actions` grants INSERT only to the service role (append-only
 * audit), so rows are written through the admin client after the caller has
 * already proven staff status. Audit failures never break the user-facing
 * action — they are logged server-side instead.
 */
async function writeAudit(moderatorId: string, entry: AuditEntry): Promise<void> {
  try {
    const { error } = await createAdminClient()
      .from("moderation_actions")
      .insert({
        moderator_id: moderatorId,
        action: entry.action,
        target_type: entry.target_type,
        target_id: entry.target_id,
        reason: entry.reason ?? null,
        metadata: entry.metadata ?? {},
      });
    if (error) console.error("moderation audit insert failed:", error.message);
  } catch (error) {
    console.error("moderation audit insert threw:", error);
  }
}

export type ReportOutcome = "actioned" | "dismissed";

/** Close a report and notify the reporter that it was reviewed. */
export async function resolveReport(
  reportId: string,
  outcome: ReportOutcome,
  note?: string,
): Promise<ActionResult> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(reportId)) return fail("bad_id");
  if (outcome !== "actioned" && outcome !== "dismissed") return fail("bad_id");

  const parsed = noteSchema.safeParse(note ?? undefined);
  if (!parsed.success) return fail("note_too_long");
  const resolutionNote = parsed.data === "" ? null : parsed.data;

  const { data: report } = await staff.session.supabase
    .from("reports")
    .select("id, reporter_id, status")
    .eq("id", reportId)
    .maybeSingle();

  if (!report) return fail("not_found");
  if (report.status === "actioned" || report.status === "dismissed") {
    return fail("already_handled");
  }

  const { error } = await staff.session.supabase
    .from("reports")
    .update({
      status: outcome,
      resolution_note: resolutionNote,
      reviewed_by: staff.moderatorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", reportId)
    .eq("status", report.status);

  if (error) return fail("error");

  await writeAudit(staff.moderatorId, {
    action: outcome === "actioned" ? "actioned_report" : "dismissed_report",
    target_type: "report",
    target_id: reportId,
    reason: resolutionNote,
  });

  // SECURITY DEFINER — bypasses RLS and the reporter's own update grants.
  await staff.session.supabase.rpc("notify", {
    p_user_id: report.reporter_id,
    p_type: "report_resolved",
    p_actor_id: staff.moderatorId,
    p_entity_type: "report",
    p_entity_id: reportId,
    p_data: { status: outcome },
  });

  const reporterEmail = await emailForUser(report.reporter_id);
  if (reporterEmail) {
    const actioned = outcome === "actioned";
    await sendEmail({
      to: reporterEmail,
      subject: actioned
        ? "Your report was reviewed — action taken"
        : "Your report was reviewed — no action needed",
      text:
        `A moderator reviewed the report you filed on Poster.\n\n` +
        `Outcome: ${actioned ? "action taken" : "dismissed"}\n` +
        (resolutionNote ? `Note: ${resolutionNote}\n` : "") +
        `\nPoster · notices for Nepal`,
      html: brandHtml({
        heading: actioned ? "Report actioned" : "Report dismissed",
        body:
          `A moderator reviewed the report you filed and marked it ` +
          `"${actioned ? "action taken" : "dismissed"}".` +
          (resolutionNote ? ` Their note: ${resolutionNote}` : ""),
        cta: { href: "/home", label: "Back to the wall" },
      }),
    });
  }

  return { ok: true };
}

export type ApplicationDecision = "approved" | "rejected";

/**
 * Approve or reject a pending contributor application. The status flip fires
 * `trg_application_reviewed`, which creates the poster profile, toggles
 * `is_verified`, and notifies the applicant — no duplicates here.
 */
export async function reviewApplication(
  applicationId: string,
  decision: ApplicationDecision,
  note?: string,
): Promise<ActionResult> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(applicationId)) return fail("bad_id");
  if (decision !== "approved" && decision !== "rejected") return fail("bad_id");

  const parsed = noteSchema.safeParse(note ?? undefined);
  if (!parsed.success) return fail("note_too_long");
  const reviewNote = parsed.data === "" ? null : parsed.data;

  const { data: application } = await staff.session.supabase
    .from("poster_applications")
    .select("id, user_id, status")
    .eq("id", applicationId)
    .maybeSingle();

  if (!application) return fail("not_found");
  if (application.status !== "pending") return fail("already_handled");

  const { error } = await staff.session.supabase
    .from("poster_applications")
    .update({
      status: decision,
      review_note: reviewNote,
      reviewed_by: staff.moderatorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", applicationId)
    .eq("status", "pending");

  if (error) {
    if (error.code === "42501") return fail("forbidden");
    return fail("error");
  }

  await writeAudit(staff.moderatorId, {
    action: decision === "approved" ? "approved_application" : "rejected_application",
    target_type: "application",
    target_id: applicationId,
    reason: reviewNote,
    metadata: { user_id: application.user_id },
  });

  const applicantEmail = await emailForUser(application.user_id);
  if (applicantEmail) {
    const approved = decision === "approved";
    await sendEmail({
      to: applicantEmail,
      subject: approved
        ? "Your Poster application was approved"
        : "An update on your Poster application",
      text:
        approved
          ? `Good news — your contributor application was approved. ` +
            `You can publish notices now.\n\nPoster · notices for Nepal`
          : `Your contributor application was not approved this time.` +
            (reviewNote ? ` Moderator note: ${reviewNote}` : "") +
            `\n\nPoster · notices for Nepal`,
      html: brandHtml({
        heading: approved
          ? "Application approved"
          : "Application not approved",
        body: approved
          ? "Good news — your contributor application was approved. You can publish notices now."
          : "Your contributor application was not approved this time." +
            (reviewNote ? ` Moderator note: ${reviewNote}` : ""),
        cta: approved
          ? { href: "/create", label: "Publish a notice" }
          : { href: "/home", label: "Back to the wall" },
      }),
    });
  }

  return { ok: true };
}

export type PosterModerationStatus = "hidden" | "active" | "removed";

/**
 * Hide, restore, or remove a poster. The protect trigger lets staff write
 * `status` (is_trusted_writer includes is_staff); sync_poster_totals reacts
 * to the status change and the creator gets a moderation_* notification.
 */
export async function setPosterModeration(
  posterId: string,
  next: PosterModerationStatus,
  reason?: string,
): Promise<ActionResult<{ status: PosterModerationStatus }>> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(posterId)) return fail("bad_id");
  if (next !== "hidden" && next !== "active" && next !== "removed") return fail("bad_id");

  const parsed = noteSchema.safeParse(reason ?? undefined);
  if (!parsed.success) return fail("note_too_long");
  const reasonNote = parsed.data === "" ? null : parsed.data;

  const { data: poster } = await staff.session.supabase
    .from("posters")
    .select("id, creator_id, status, title")
    .eq("id", posterId)
    .maybeSingle();

  if (!poster) return fail("not_found");
  if (poster.status === next) return fail("already_handled");

  const { error } = await staff.session.supabase
    .from("posters")
    .update({ status: next })
    .eq("id", posterId);

  if (error) {
    if (error.code === "42501") return fail("forbidden");
    return fail("error");
  }

  const auditAction =
    next === "hidden" ? "poster_hidden" : next === "active" ? "poster_restored" : "poster_removed";
  await writeAudit(staff.moderatorId, {
    action: auditAction,
    target_type: "poster",
    target_id: posterId,
    reason: reasonNote,
  });

  const notificationType =
    next === "hidden"
      ? "moderation_hidden"
      : next === "active"
        ? "moderation_restored"
        : "moderation_removed";

  await staff.session.supabase.rpc("notify", {
    p_user_id: poster.creator_id,
    p_type: notificationType,
    p_actor_id: staff.moderatorId,
    p_entity_type: "poster",
    p_entity_id: posterId,
    p_data: { reason: reasonNote, title: poster.title },
  });

  return { ok: true, status: next };
}
