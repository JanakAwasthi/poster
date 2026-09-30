import { NextResponse } from "next/server";

import { brandHtml, emailForUser, sendEmail } from "@/lib/email";
import type { Database } from "@/lib/supabase/database.types";
import { getRouteSession } from "@/lib/supabase/request";
import { onboardingSchema } from "@/lib/validation/profiles";

export const dynamic = "force-dynamic";

type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];
type PrefsInsert = Database["public"]["Tables"]["user_preferences"]["Insert"];

/**
 * Mobile twin of the `completeOnboarding` Server Function — same optional
 * payload (shared schema), same profile + user_preferences writes, but the
 * web version's `redirect("/home")` becomes a plain 200: the app navigates
 * itself. Status codes: 401 no session, 400 bad body, 200 ok.
 * Welcome email mirrors the web action and never blocks the response.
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

  const parsed = onboardingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const userId = session.user.id;

  const fullName = parsed.data.fullName || undefined;
  const city = parsed.data.city || undefined;
  const area = parsed.data.area || undefined;
  const interests = parsed.data.interests ?? [];

  if (fullName || city) {
    const update: ProfileUpdate = {};
    if (fullName) update.full_name = fullName;
    if (city) update.city = city;

    const { error } = await session.supabase
      .from("profiles")
      .update(update)
      .eq("id", userId);
    if (error) {
      return NextResponse.json({ error: "error" }, { status: 500 });
    }
  }

  if (city || area || interests.length > 0) {
    const prefs: PrefsInsert = { user_id: userId };
    if (city) prefs.city = city;
    if (area) prefs.area = area;
    if (interests.length > 0) prefs.feed_prefs = { interests };

    const { error } = await session.supabase
      .from("user_preferences")
      .upsert(prefs, { onConflict: "user_id" });
    if (error) {
      return NextResponse.json({ error: "error" }, { status: 500 });
    }
  }

  // Welcome mail — mirrors the web action (which sends before redirect()).
  const email = await emailForUser(userId);
  if (email) {
    await sendEmail({
      to: email,
      subject: "Welcome to the wall",
      text:
        `You're on Poster. ${city ? `Notices from ${city} will show up in your feed. ` : ""}` +
        `Paste up your first notice whenever you're ready.\n\n` +
        `Poster · notices for Nepal`,
      html: brandHtml({
        heading: `Welcome${fullName ? `, ${fullName.split(" ")[0]}` : ""} to Poster`,
        body:
          `You're on the wall.` +
          (city ? ` Notices from ${city} will show up in your feed.` : "") +
          ` Paste up your first notice whenever you're ready.`,
        cta: { href: "/create", label: "Publish your first notice" },
      }),
    });
  }

  return NextResponse.json({ ok: true });
}
