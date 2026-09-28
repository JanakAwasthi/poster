"use server";

import { z } from "zod";

import { fail, getViewer, type ActionResult } from "@/lib/auth";
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from "@/lib/reports";

/**
 * Report Server Function: one insert, guard rails split between here and the
 * database. The hard rules (unique reporter+target, self-report check,
 * 10 reports/hour with weight scoring) are enforced by the `reports` table
 * and `trg_reports_before_insert`; we pre-check what deserves a friendly
 * message and translate whatever the database still rejects.
 */

const reportSchema = z.object({
  targetType: z.enum(["poster", "comment", "user"]),
  targetId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(REPORT_DETAILS_MAX),
});

export async function submitReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string;
}): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer.userId) return fail("auth");

  const parsed = reportSchema.safeParse({
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
    details: input.details ?? "",
  });
  if (!parsed.success) return fail("bad_input");

  const { targetType, targetId, reason, details } = parsed.data;
  const userId = viewer.userId;

  // Friendly pre-checks: RLS would reject these anyway, but with an opaque
  // 42501/23514 instead of a sentence the user can act on.
  if (targetType === "user" && targetId === userId) return fail("self");

  if (targetType === "poster") {
    const { data } = await viewer.supabase
      .from("posters")
      .select("id, creator_id")
      .eq("id", targetId)
      .maybeSingle();
    if (!data) return fail("not_found");
    if (data.creator_id === userId) return fail("self");
  } else if (targetType === "comment") {
    // Soft-deleted comments are invisible to the select policy — a report
    // against one lands here as not_found, which is the right answer.
    const { data } = await viewer.supabase
      .from("comments")
      .select("id, user_id")
      .eq("id", targetId)
      .maybeSingle();
    if (!data) return fail("not_found");
    if (data.user_id === userId) return fail("self");
  } else {
    const { data } = await viewer.supabase
      .from("profiles")
      .select("id")
      .eq("id", targetId)
      .maybeSingle();
    if (!data) return fail("not_found");
  }

  const { error } = await viewer.supabase.from("reports").insert({
    reporter_id: userId,
    target_type: targetType,
    target_id: targetId,
    reason,
    details: details.length > 0 ? details : null,
  });

  if (error) {
    // Unique (reporter_id, target_type, target_id).
    if (error.code === "23505") return fail("already_reported");
    // trg_reports_before_insert rate limit (10/hour) and the CHECK constraint.
    if (error.message.includes("rate_limited")) return fail("rate_limited");
    if (error.message.includes("report_not_self")) return fail("self");
    return fail("error");
  }

  return { ok: true };
}
