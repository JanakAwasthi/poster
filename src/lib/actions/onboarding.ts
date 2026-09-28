"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { fail, requireAuth, type ActionResult } from "@/lib/auth";
import { brandHtml, emailForUser, sendEmail } from "@/lib/email";
import type { Database } from "@/lib/supabase/database.types";

type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];
type PrefsInsert = Database["public"]["Tables"]["user_preferences"]["Insert"];

/**
 * Onboarding Server Function: save the basics that power the For You feed
 * (city) and the interest chips (feed_prefs.interests). Every field is
 * optional — the whole point is to get people to the wall fast — but the
 * page always offers the form before the skip link.
 */

const onboardingSchema = z.object({
  fullName: z.string().trim().max(80, "That name is too long.").optional(),
  city: z.string().trim().max(60, "That city name is too long.").optional(),
  area: z.string().trim().max(60, "That area name is too long.").optional(),
  interests: z
    .array(z.uuid("Interest ids must be category ids."))
    .max(12, "Pick at most 12 interests.")
    .optional(),
});

export type OnboardingInput = z.input<typeof onboardingSchema>;

export async function completeOnboarding(
  input: OnboardingInput,
): Promise<ActionResult> {
  const session = await requireAuth();

  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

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
      .eq("id", session.userId);
    if (error) return fail("error");
  }

  if (city || area || interests.length > 0) {
    const prefs: PrefsInsert = { user_id: session.userId };
    if (city) prefs.city = city;
    if (area) prefs.area = area;
    if (interests.length > 0) prefs.feed_prefs = { interests };

    const { error } = await session.supabase
      .from("user_preferences")
      .upsert(prefs, { onConflict: "user_id" });
    if (error) return fail("error");
  }

  // Welcome mail goes out before redirect() — redirect throws to signal
  // navigation, so nothing after it would ever run.
  const email = await emailForUser(session.userId);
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

  // redirect() throws — that is how it signals the navigation.
  redirect("/home");
}
