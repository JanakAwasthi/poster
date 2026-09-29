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

  const parsed = noteSchema.safeParse(note ?? "");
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

  const parsed = noteSchema.safeParse(note ?? "");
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

  const parsed = noteSchema.safeParse(reason ?? "");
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

export type CommentModerationStatus = "hidden" | "active";

export async function setCommentModeration(
  commentId: string,
  next: CommentModerationStatus,
  reason?: string,
): Promise<ActionResult<{ status: CommentModerationStatus }>> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(commentId)) return fail("bad_id");
  if (next !== "hidden" && next !== "active") return fail("bad_id");

  const parsed = noteSchema.safeParse(reason ?? "");
  if (!parsed.success) return fail("note_too_long");
  const reasonNote = parsed.data === "" ? null : parsed.data;

  const admin = createAdminClient();
  const { data: comment } = await admin
    .from("comments")
    .select("id, user_id, deleted_at")
    .eq("id", commentId)
    .maybeSingle();

  if (!comment) return fail("not_found");
  const isDeleted = comment.deleted_at !== null;
  if ((next === "hidden" && isDeleted) || (next === "active" && !isDeleted)) {
    return fail("already_handled");
  }

  const { error } = await admin
    .from("comments")
    .update({ deleted_at: next === "hidden" ? new Date().toISOString() : null })
    .eq("id", commentId);

  if (error) return fail("error");

  await writeAudit(staff.moderatorId, {
    action: next === "hidden" ? "comment_hidden" : "comment_restored",
    target_type: "comment",
    target_id: commentId,
    reason: reasonNote,
  });

  await staff.session.supabase.rpc("notify", {
    p_user_id: comment.user_id,
    p_type: next === "hidden" ? "moderation_hidden" : "moderation_restored",
    p_actor_id: staff.moderatorId,
    p_entity_type: "comment",
    p_entity_id: commentId,
    p_data: { reason: reasonNote },
  });

  return { ok: true, status: next };
}

export async function deleteMemberAccount(
  userId: string,
  reason?: string,
): Promise<ActionResult> {
  const session = await requireAuth();
  if (session.profile?.role !== "admin") return fail("forbidden");
  if (!isUuid(userId)) return fail("bad_id");
  if (userId === session.userId) return fail("self_target");

  const parsed = noteSchema.safeParse(reason ?? "");
  if (!parsed.success) return fail("note_too_long");
  const reasonNote = parsed.data === "" ? null : parsed.data;

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("id, username, role")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return fail("not_found");
  if (profile.role === "admin" || profile.role === "moderator") {
    return fail("staff_account");
  }

  const { count: history } = await admin
    .from("moderation_actions")
    .select("id", { count: "exact", head: true })
    .eq("moderator_id", userId);
  if ((history ?? 0) > 0) return fail("staff_history");

  const { data: posters } = await admin
    .from("posters")
    .select("id")
    .eq("creator_id", userId);
  const posterIds = (posters ?? []).map((row) => row.id);

  let removedComments = 0;
  if (posterIds.length > 0) {
    const { data: comments } = await admin
      .from("comments")
      .select("id, parent_id")
      .in("poster_id", posterIds);
    if (comments === null) return fail("error");

    const remaining = new Map<string, string | null>(
      comments.map((row) => [row.id, row.parent_id]),
    );
    while (remaining.size > 0) {
      const referenced = new Set(
        [...remaining.values()].filter((value): value is string => value !== null),
      );
      const leaves = [...remaining.keys()].filter((id) => !referenced.has(id));
      if (leaves.length === 0) return fail("error");
      const { error } = await admin.from("comments").delete().in("id", leaves);
      if (error) return fail("error");
      removedComments += leaves.length;
      for (const id of leaves) remaining.delete(id);
    }

    const { error } = await admin.from("posters").delete().in("id", posterIds);
    if (error) return fail("error");
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return fail("error");

  await writeAudit(session.userId, {
    action: "deleted_member",
    target_type: "user",
    target_id: userId,
    reason: reasonNote,
    metadata: {
      username: profile.username,
      posters: posterIds.length,
      comments: removedComments,
    },
  });

  return { ok: true };
}

export type VerificationDecision = "approved" | "rejected";

/**
 * Approve or reject a pending verification request. Approval also flips
 * profiles.is_verified through the admin client — `trg_profiles_protect`
 * allows the service role, so staff sessions don't need profiles UPDATE RLS.
 * No in-app notification: the notification_type enum has no verification
 * value, so the member hears back by email.
 */
export async function reviewVerificationRequest(
  requestId: string,
  decision: VerificationDecision,
  note?: string,
): Promise<ActionResult> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(requestId)) return fail("bad_id");
  if (decision !== "approved" && decision !== "rejected") return fail("bad_id");

  const parsed = noteSchema.safeParse(note ?? "");
  if (!parsed.success) return fail("note_too_long");
  const reviewNote = parsed.data === "" ? null : parsed.data;

  const { data: request } = await staff.session.supabase
    .from("verification_requests")
    .select("id, user_id, status")
    .eq("id", requestId)
    .maybeSingle();

  if (!request) return fail("not_found");
  if (request.status !== "pending") return fail("already_handled");

  const { error } = await staff.session.supabase
    .from("verification_requests")
    .update({
      status: decision,
      review_note: reviewNote,
      reviewed_by: staff.moderatorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .eq("status", "pending");

  if (error) {
    if (error.code === "42501") return fail("forbidden");
    return fail("error");
  }

  if (decision === "approved") {
    const { error: badgeError } = await createAdminClient()
      .from("profiles")
      .update({ is_verified: true })
      .eq("id", request.user_id);
    if (badgeError) {
      console.error("verification badge flip failed:", badgeError.message);
    }
  }

  await writeAudit(staff.moderatorId, {
    action: decision === "approved" ? "approved_verification" : "rejected_verification",
    target_type: "verification",
    target_id: requestId,
    reason: reviewNote,
    metadata: { user_id: request.user_id },
  });

  const memberEmail = await emailForUser(request.user_id);
  if (memberEmail) {
    const approved = decision === "approved";
    await sendEmail({
      to: memberEmail,
      subject: approved
        ? "You're verified on Poster"
        : "An update on your verification request",
      text:
        approved
          ? `Your account now carries the verified contributor badge.\n\n` +
            `Poster · notices for Nepal`
          : `Your verification request was not approved this time.` +
            (reviewNote ? ` Staff note: ${reviewNote}` : "") +
            `\n\nPoster · notices for Nepal`,
      html: brandHtml({
        heading: approved ? "Verification approved" : "Verification not approved",
        body: approved
          ? "Your account now carries the verified contributor badge."
          : "Your verification request was not approved this time." +
            (reviewNote ? ` Staff note: ${reviewNote}` : ""),
        cta: { href: "/settings", label: "Open settings" },
      }),
    });
  }

  return { ok: true };
}

/**
 * Manual badge correction from member search — approve/reject flow is the
 * main path, this lets staff grant or revoke outside it (each flip is
 * audited). Service role bypasses the profiles protect trigger's row policy.
 */
export async function setMemberVerification(
  userId: string,
  verified: boolean,
  reason?: string,
): Promise<ActionResult> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");
  if (!isUuid(userId)) return fail("bad_id");

  const parsed = noteSchema.safeParse(reason ?? "");
  if (!parsed.success) return fail("note_too_long");
  const reasonNote = parsed.data === "" ? null : parsed.data;

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("id, username, is_verified")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return fail("not_found");
  if (profile.is_verified === verified) return fail("already_handled");

  const { error } = await admin
    .from("profiles")
    .update({ is_verified: verified })
    .eq("id", userId);
  if (error) return fail("error");

  await writeAudit(staff.moderatorId, {
    action: verified ? "granted_verification" : "revoked_verification",
    target_type: "user",
    target_id: userId,
    reason: reasonNote,
    metadata: { username: profile.username },
  });

  return { ok: true };
}

export type MemberSearchRow = {
  id: string;
  username: string | null;
  fullName: string | null;
  role: string;
  isVerified: boolean;
  postCount: number;
  createdAt: string;
};

export async function searchMembers(
  query: string,
): Promise<ActionResult<{ members: MemberSearchRow[] }>> {
  const staff = await requireStaff();
  if (!staff) return fail("forbidden");

  const term = query.trim().replace(/[,%_()\\]/g, " ").replace(/\s+/g, " ").trim();
  if (term.length < 1) return fail("empty_query");
  if (term.length > 50) return fail("bad_query");

  const { data, error } = await staff.session.supabase
    .from("profiles")
    .select("id, username, full_name, role, is_verified, post_count, created_at")
    .or(`username.ilike.%${term}%,full_name.ilike.%${term}%`)
    .order("created_at", { ascending: false })
    .limit(8);

  if (error) return fail("error");

  const members: MemberSearchRow[] = (data ?? []).map((row) => ({
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    isVerified: row.is_verified,
    postCount: row.post_count,
    createdAt: row.created_at,
  }));

  return { ok: true, members };
}
