"use server";

import { fail, requireAuth, type ActionResult } from "@/lib/auth";
import { brandHtml, emailForUser, sendEmail } from "@/lib/email";
import {
  applicationSchema,
  type ApplicationInput,
} from "@/lib/validation/applications";

export type { ApplicationInput };

/**
 * Apply for contributor status (Poster Mode). One pending application at a
 * time; approval happens through the moderation queue and creates the
 * poster_profiles row that unlocks publishing.
 */
export async function submitApplication(
  input: ApplicationInput,
): Promise<ActionResult<{ applicationId: string }>> {
  const session = await requireAuth();

  const parsed = applicationSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid");
  }
  const v = parsed.data;

  const { data: approved } = await session.supabase
    .from("poster_profiles")
    .select("user_id")
    .eq("user_id", session.userId)
    .maybeSingle();
  if (approved) return fail("already_contributor");

  const { data: pending } = await session.supabase
    .from("poster_applications")
    .select("id")
    .eq("user_id", session.userId)
    .eq("status", "pending")
    .limit(1);
  if (pending && pending.length > 0) return fail("pending");

  const { data, error } = await session.supabase
    .from("poster_applications")
    .insert({
      user_id: session.userId,
      full_name: v.fullName,
      phone: v.phone,
      city: v.city,
      municipality: v.municipality,
      organization: v.organization || null,
      occupation: v.occupation || null,
      reason: v.reason,
      public_info: v.publicInfo || null,
    })
    .select("id")
    .single();

  if (error) {
    // The insert policy runs check_rate_limit(3 / 24h); a denial surfaces
    // as an RLS violation since our user_id always matches.
    if (error.code === "42501") return fail("rate_limited");
    return fail("error");
  }

  // Confirmation email — never blocks the action if delivery fails.
  const email = await emailForUser(session.userId);
  if (email) {
    await sendEmail({
      to: email,
      subject: "We received your contributor application",
      text:
        `Hi ${v.fullName},\n\n` +
        `Your Poster contributor application is in the queue. A moderator ` +
        `reads every one — you will hear back either way.\n\n` +
        `Poster · notices for Nepal`,
      html: brandHtml({
        heading: "Application received",
        body:
          `Hi ${v.fullName}, your Poster contributor application is in the ` +
          `queue. A moderator reads every one — you will hear back either way.`,
        cta: { href: "/applications", label: "Track your application" },
      }),
    });
  }

  return { ok: true, applicationId: data.id };
}
