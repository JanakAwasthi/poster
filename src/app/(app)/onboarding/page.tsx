import type { Metadata } from "next";

import { requireAuth } from "@/lib/auth";
import { OnboardingForm } from "@/components/onboarding-form";
import { VerifiedToast } from "@/components/verified-toast";

export const metadata: Metadata = {
  title: "Set up your board",
  description: "Name, place, interests — then straight to the wall.",
};

/**
 * First stop after signup (and reachable any time from Settings). One short
 * form; the skip link is always there so nothing here is a gate.
 */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string }>;
}) {
  const session = await requireAuth();
  const { verified } = await searchParams;

  const { data: categories } = await session.supabase
    .from("categories")
    .select("id, name, name_ne")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      {verified === "1" ? (
        <>
          <VerifiedToast />
          <p
            role="status"
            className="mono mb-4 inline-block border border-amber bg-amber px-2.5 py-1 text-xs font-bold tracking-[0.08em] text-on-accent"
          >
            ✓ Email verified — welcome to Poster
          </p>
        </>
      ) : null}
      <p className="eyebrow mb-2">नमस्ते · Welcome</p>
      <h1 className="text-3xl sm:text-4xl">Set up your board</h1>
      <p className="mt-2 text-ink-soft">
        Tell us where you are and what you care about, so your wall starts with
        the notices that matter to your street.
      </p>

      <OnboardingForm
        fullName={session.profile?.full_name ?? ""}
        city={session.profile?.city ?? ""}
        area={session.profile?.area ?? ""}
        categories={(categories ?? []) as Array<{
          id: string;
          name: string;
          name_ne: string | null;
        }>}
      />
    </main>
  );
}
