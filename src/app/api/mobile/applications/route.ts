import { NextResponse } from "next/server";

import { brandHtml, emailForUser, sendEmail } from "@/lib/email";
import { getRouteSession } from "@/lib/supabase/request";
import { applicationSchema } from "@/lib/validation/applications";

export const dynamic = "force-dynamic";

/**
 * Mobile twin of the `submitApplication` Server Function — the Android app
 * has no cookies, so the same rules run here behind `Authorization: Bearer`.
 * Body: exactly the web application form payload (validated by the shared
 * schema). Status codes: 401 no session, 400 bad body, 409 already a
 * contributor / application pending, 429 rate limited (3/24h DB rule), 201 ok.
 * Confirmation email mirrors the web action and never blocks the response.
 */
export async function POST(req: Request) {
  const session = await getRouteSession(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = applicationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "invalid_body",
        message: parsed.error.issues[0]?.message ?? "invalid",
      },
      { status: 400 },
    );
  }
  const v = parsed.data;
  const userId = session.user.id;

  const { data: approved } = await session.supabase
    .from("poster_profiles")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (approved) {
    return NextResponse.json(
      { error: "already_contributor" },
      { status: 409 },
    );
  }

  const { data: pending } = await session.supabase
    .from("poster_applications")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "pending")
    .limit(1);
  if (pending && pending.length > 0) {
    return NextResponse.json({ error: "pending" }, { status: 409 });
  }

  const { data, error } = await session.supabase
    .from("poster_applications")
    .insert({
      user_id: userId,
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
    if (error.code === "42501") {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    return NextResponse.json({ error: "error" }, { status: 500 });
  }

  // Confirmation email — never blocks the response if delivery fails.
  const email = await emailForUser(userId);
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

  return NextResponse.json({ applicationId: data.id }, { status: 201 });
}
