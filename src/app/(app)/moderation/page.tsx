import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";

import { requireAuth } from "@/lib/auth";
import { clampText } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ModerationConsole,
  type ApplicationView,
  type AuditView,
  type CommentRowView,
  type PostView,
  type ReportTargetView,
  type ReportView,
  type VerificationView,
} from "@/components/moderation-console";

const REPORT_QUEUE = 30;
const APPLICATION_QUEUE = 30;
const AUDIT_LIMIT = 8;
const POSTS_LIMIT = 12;
const COMMENT_LIMIT = 12;

export default async function ModerationPage() {
  const session = await requireAuth();
  const role = session.profile?.role;
  if (role !== "moderator" && role !== "admin") notFound();

  const { supabase } = session;
  const admin = createAdminClient();

  // Queues run through the member's own session: RLS (is_staff) proves the
  // right on every row, so a regression in this page can't leak to non-staff.
  const [reportsRes, applicationsRes, verificationsRes, actionsRes, postsRes] =
    await Promise.all([
      supabase
        .from("reports")
        .select(
          "id, reporter_id, target_type, target_id, reason, details, weight, status, created_at",
        )
        .in("status", ["open", "reviewing"])
        .order("created_at", { ascending: true })
        .limit(REPORT_QUEUE),
      supabase
        .from("poster_applications")
        .select(
          "id, user_id, full_name, phone, city, municipality, organization, occupation, reason, public_info, created_at",
        )
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(APPLICATION_QUEUE),
      supabase
        .from("verification_requests")
        .select("id, user_id, note, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(APPLICATION_QUEUE),
      supabase
        .from("moderation_actions")
        .select("id, moderator_id, action, target_type, target_id, reason, created_at")
        .order("created_at", { ascending: false })
        .limit(AUDIT_LIMIT),
      supabase
        .from("posters")
        .select("id, title, status, creator_id, created_at")
        .order("created_at", { ascending: false })
        .limit(POSTS_LIMIT),
    ]);

  const reports = reportsRes.data ?? [];
  const applications = applicationsRes.data ?? [];
  const verifications = verificationsRes.data ?? [];
  const actions = actionsRes.data ?? [];
  const recentPosts = postsRes.data ?? [];

  const profileIds = new Set<string>();
  for (const report of reports) {
    profileIds.add(report.reporter_id);
    if (report.target_type === "user") profileIds.add(report.target_id);
  }
  for (const application of applications) profileIds.add(application.user_id);
  for (const verification of verifications) profileIds.add(verification.user_id);
  for (const action of actions) profileIds.add(action.moderator_id);
  for (const post of recentPosts) profileIds.add(post.creator_id);

  const posterIds = reports
    .filter((report) => report.target_type === "poster")
    .map((report) => report.target_id);
  const commentIds = reports
    .filter((report) => report.target_type === "comment")
    .map((report) => report.target_id);

  const [profilesRes, postersRes, commentsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, full_name")
      .in("id", [...profileIds]),
    posterIds.length > 0
      ? supabase.from("posters").select("id, title, status").in("id", posterIds)
      : Promise.resolve({ data: [] as { id: string; title: string; status: string }[] }),
    commentIds.length > 0
      ? admin
          .from("comments")
          .select("id, poster_id, body, deleted_at")
          .in("id", commentIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            poster_id: string;
            body: string;
            deleted_at: string | null;
          }[],
        }),
  ]);

  const profiles = new Map<string, { username: string | null; fullName: string | null }>();
  for (const row of profilesRes.data ?? []) {
    profiles.set(row.id, { username: row.username, fullName: row.full_name });
  }
  const posters = new Map<string, { title: string; status: string }>();
  for (const row of postersRes.data ?? []) {
    posters.set(row.id, { title: row.title, status: row.status });
  }
  const comments = new Map<
    string,
    { poster_id: string; body: string; deleted_at: string | null }
  >();
  for (const row of commentsRes.data ?? []) {
    comments.set(row.id, {
      poster_id: row.poster_id,
      body: row.body,
      deleted_at: row.deleted_at,
    });
  }

  function targetFor(report: {
    target_type: string;
    target_id: string;
  }): ReportTargetView {
    if (report.target_type === "poster") {
      const poster = posters.get(report.target_id);
      return poster
        ? { type: "poster", id: report.target_id, title: poster.title, status: poster.status }
        : { type: "missing" };
    }
    if (report.target_type === "comment") {
      const comment = comments.get(report.target_id);
      return comment
        ? {
            type: "comment",
            id: report.target_id,
            posterId: comment.poster_id,
            excerpt: clampText(comment.body.replace(/\s+/g, " ").trim(), 140),
            deleted: comment.deleted_at !== null,
          }
        : { type: "missing" };
    }
    const profile = profiles.get(report.target_id);
    return profile
      ? {
          type: "user",
          id: report.target_id,
          username: profile.username ?? "member",
          fullName: profile.fullName,
        }
      : { type: "missing" };
  }

  const reportViews: ReportView[] = reports.map((report) => ({
    id: report.id,
    reason: report.reason,
    details: report.details,
    weight: Number(report.weight),
    status: report.status,
    createdAt: report.created_at,
    reporter: profiles.get(report.reporter_id) ?? null,
    target: targetFor(report),
  }));

  const applicationViews: ApplicationView[] = applications.map((application) => ({
    id: application.id,
    fullName: application.full_name,
    phone: application.phone,
    city: application.city,
    municipality: application.municipality,
    organization: application.organization,
    occupation: application.occupation,
    reason: application.reason,
    publicInfo: application.public_info,
    createdAt: application.created_at,
    username: profiles.get(application.user_id)?.username ?? null,
  }));

  const verificationViews: VerificationView[] = verifications.map((request) => ({
    id: request.id,
    note: request.note,
    createdAt: request.created_at,
    username: profiles.get(request.user_id)?.username ?? null,
    fullName: profiles.get(request.user_id)?.fullName ?? null,
  }));

  const actionViews: AuditView[] = actions.map((action) => ({
    id: action.id,
    action: action.action,
    targetType: action.target_type,
    targetId: action.target_id,
    reason: action.reason,
    createdAt: action.created_at,
    moderator: profiles.get(action.moderator_id)?.username ?? null,
  }));

  const postViews: PostView[] = recentPosts.map((post) => ({
    id: post.id,
    title: post.title,
    status: post.status,
    createdAt: post.created_at,
    creator: profiles.get(post.creator_id)?.username ?? null,
  }));

  const { data: recentComments } = await admin
    .from("comments")
    .select("id, poster_id, user_id, body, deleted_at, created_at")
    .order("created_at", { ascending: false })
    .limit(COMMENT_LIMIT);

  const commentRows = recentComments ?? [];
  const commentPosterIds = [...new Set(commentRows.map((row) => row.poster_id))];
  const commentUserIds = [...new Set(commentRows.map((row) => row.user_id))];

  const [commentPostersRes, commentAuthorsRes] = await Promise.all([
    commentPosterIds.length > 0
      ? admin.from("posters").select("id, title").in("id", commentPosterIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    commentUserIds.length > 0
      ? admin.from("profiles").select("id, username").in("id", commentUserIds)
      : Promise.resolve({ data: [] as { id: string; username: string | null }[] }),
  ]);

  const commentPosters = new Map<string, string>(
    (commentPostersRes.data ?? []).map(
      (row) => [row.id, row.title] as [string, string],
    ),
  );
  const commentAuthors = new Map<string, string | null>(
    (commentAuthorsRes.data ?? []).map(
      (row) => [row.id, row.username] as [string, string | null],
    ),
  );

  const commentViews: CommentRowView[] = commentRows.map((row) => ({
    id: row.id,
    posterId: row.poster_id,
    posterTitle: commentPosters.get(row.poster_id) ?? null,
    body: row.body,
    author: commentAuthors.get(row.user_id) ?? null,
    deleted: row.deleted_at !== null,
    createdAt: row.created_at,
  }));

  return (
    <main className="shell py-8">
      <header className="mb-6 max-w-2xl">
        <p className="eyebrow mb-2">Staff only · कर्मचारी</p>
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 shrink-0 text-stone" aria-hidden />
          <h1 className="font-display text-3xl sm:text-4xl">
            The moderation desk
          </h1>
        </div>
        <p className="mt-2 text-ink-soft">
          Review applications, work the report queue, and keep the wall clean.
        </p>
      </header>
      <ModerationConsole
        reports={reportViews}
        applications={applicationViews}
        verifications={verificationViews}
        actions={actionViews}
        posts={postViews}
        comments={commentViews}
        canManageUsers={role === "admin"}
      />
    </main>
  );
}
