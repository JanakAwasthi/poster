import type { Metadata } from "next";

import { requireAuth } from "@/lib/auth";
import { SettingsForm } from "@/components/settings-form";
import { VerificationCard } from "@/components/verification-card";

export const metadata: Metadata = {
  title: "Settings",
  description: "Profile, privacy and account controls.",
};

/**
 * Server loads the profile + preferences rows (RLS already scopes both to
 * the owner) and hands plain defaults to the form; saving is one Server
 * Function round-trip.
 */
export default async function SettingsPage() {
  const session = await requireAuth();

  const [{ data: prefs }, { data: authUser }, { data: verification }] =
    await Promise.all([
      session.supabase
        .from("user_preferences")
        .select("show_phone, allow_messages_from")
        .eq("user_id", session.userId)
        .maybeSingle(),
      session.supabase.auth.getUser(),
      session.supabase
        .from("verification_requests")
        .select("id, status, note, review_note, created_at")
        .eq("user_id", session.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const profile = session.profile;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="eyebrow mb-2">Your board, your rules</p>
        <h1 className="font-display text-3xl sm:text-4xl">Settings</h1>
        <p className="mt-2 text-ink-soft">
          Profile, privacy, and how the wall reaches you.
        </p>
      </header>

      <SettingsForm
        email={authUser.user?.email ?? "—"}
        avatarUrl={profile?.avatar_url ?? null}
        defaults={{
          fullName: profile?.full_name ?? "",
          bio: profile?.bio ?? "",
          city: profile?.city ?? "",
          municipality: profile?.municipality ?? "",
          area: profile?.area ?? "",
          showPhone: prefs?.show_phone ?? true,
          allowMessagesFrom: prefs?.allow_messages_from ?? "everyone",
        }}
      />

      <VerificationCard
        isVerified={profile?.is_verified ?? false}
        request={
          verification
            ? {
                id: verification.id,
                status: verification.status,
                note: verification.note,
                reviewNote: verification.review_note,
                createdAt: verification.created_at,
              }
            : null
        }
      />
    </main>
  );
}
