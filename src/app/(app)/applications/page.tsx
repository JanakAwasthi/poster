import Link from "next/link";
import { BadgeCheck, CheckCircle2 } from "lucide-react";

import { ApplicationForm } from "@/components/application-form";
import { requireAuth } from "@/lib/auth";
import { relativeTime } from "@/lib/format";

type ApplicationRow = {
  id: string;
  status: "pending" | "approved" | "rejected" | "suspended";
  review_note: string | null;
  created_at: string;
};

const STATUS_COPY: Record<ApplicationRow["status"], string> = {
  pending: "In review",
  approved: "Approved",
  rejected: "Not approved",
  suspended: "Suspended",
};

const STATUS_STYLES: Record<ApplicationRow["status"], string> = {
  pending: "border-marigold text-ink",
  approved: "border-moss text-moss",
  rejected: "border-line-strong text-stone",
  suspended: "border-crimson text-crimson",
};

export default async function ApplicationsPage() {
  const session = await requireAuth();

  const [approvedResult, applicationsResult] = await Promise.all([
    session.supabase
      .from("poster_profiles")
      .select("display_name, joined_at")
      .eq("user_id", session.userId)
      .maybeSingle(),
    session.supabase
      .from("poster_applications")
      .select("id, status, review_note, created_at")
      .eq("user_id", session.userId)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const approved = approvedResult.data;
  const applications = (applicationsResult.data ?? []) as ApplicationRow[];
  const hasPending = applications.some((row) => row.status === "pending");

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="eyebrow mb-2">Contributor application</p>
        <h1 className="font-display text-3xl text-ink sm:text-4xl">
          {approved ? "You can post" : "Apply to post"}
        </h1>
        <p className="mt-2 text-ink-soft">
          Apply once, post after a quick review — up to 20 notices a day as a
          contributor.
        </p>
      </header>

      {approved ? (
        <div className="notice space-y-4 p-7">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-moss" aria-hidden />
            <p className="font-display text-xl text-ink">
              Approved as a contributor
            </p>
          </div>
          <p className="text-ink-soft">
            Your contributor card shows as{" "}
            <span className="font-semibold text-ink">
              {approved.display_name}
            </span>
            . You can publish up to 20 posters a day.
          </p>
          <Link href="/create" className="btn btn-primary inline-flex">
            Create a poster
          </Link>
        </div>
      ) : hasPending ? (
        <div className="notice space-y-3 p-7">
          <div className="flex items-center gap-3">
            <BadgeCheck className="h-6 w-6 text-marigold" aria-hidden />
            <p className="font-display text-xl text-ink">
              Your application is in review
            </p>
          </div>
          <p className="text-ink-soft">
            A moderator will look it over — usually within a day. You will get
            a notification either way.
          </p>
        </div>
      ) : (
        <ApplicationForm
          defaults={{
            fullName: session.profile?.full_name ?? "",
            city: session.profile?.city ?? "",
            municipality: session.profile?.municipality ?? "",
          }}
        />
      )}

      {applications.length > 0 && (
        <section className="notice mt-5 p-6 sm:p-7">
          <h2 className="font-display text-xl text-ink">History</h2>
          <ul className="mt-4 space-y-3">
            {applications.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 last:border-0 last:pb-0"
              >
                <div>
                  <span
                    className={`chip !py-0.5 !text-xs ${STATUS_STYLES[row.status]}`}
                  >
                    {STATUS_COPY[row.status]}
                  </span>
                  <span className="ml-2 text-sm text-stone">
                    submitted {relativeTime(row.created_at)}
                  </span>
                  {row.review_note && (
                    <p className="mt-1 text-sm text-ink-soft">
                      “{row.review_note}”
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
