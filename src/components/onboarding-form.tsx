"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { completeOnboarding } from "@/lib/actions/onboarding";

type CategoryOption = {
  id: string;
  name: string;
  name_ne: string | null;
};

type Props = {
  fullName: string;
  city: string;
  area: string;
  categories: CategoryOption[];
};

const INPUT =
  "w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30";

/**
 * One screen, no wizard: name, place, interests, done. Success never returns —
 * the server action redirects to /home — so a resolved promise only happens
 * for failures.
 */
export function OnboardingForm({
  fullName: initialName,
  city: initialCity,
  area: initialArea,
  categories,
}: Props) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialName);
  const [city, setCity] = useState(initialCity);
  const [area, setArea] = useState(initialArea);
  const [interests, setInterests] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  function toggleInterest(id: string) {
    setInterests((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : current.length >= 12
          ? current
          : [...current, id],
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const result = await completeOnboarding({
        fullName: fullName.trim() || undefined,
        city: city.trim() || undefined,
        area: area.trim() || undefined,
        interests,
      });
      if (!result.ok) {
        toast.error("Could not save your setup. Please try again.");
        setSubmitting(false);
      }
    } catch {
      toast.error("Could not save your setup. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="notice mt-8 space-y-6 p-6 sm:p-8">
      <section className="space-y-4">
        <div>
          <label
            htmlFor="onboarding-name"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
          >
            What should people call you?
          </label>
          <input
            id="onboarding-name"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Sita Shrestha"
            maxLength={80}
            className={INPUT}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="onboarding-city"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Your city
            </label>
            <input
              id="onboarding-city"
              type="text"
              autoComplete="address-level2"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Kathmandu"
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label
              htmlFor="onboarding-area"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Area or neighbourhood
            </label>
            <input
              id="onboarding-area"
              type="text"
              autoComplete="address-level3"
              value={area}
              onChange={(event) => setArea(event.target.value)}
              placeholder="Baneshwar, Kathmandu"
              maxLength={60}
              className={INPUT}
            />
          </div>
        </div>
      </section>

      <section>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.1em] text-stone">
          What are you interested in?
        </p>
        <p className="mb-3 text-sm text-ink-soft">
          Pick a few — they tune your wall. You can change them later.
        </p>
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => {
            const active = interests.includes(category.id);
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => toggleInterest(category.id)}
                aria-pressed={active}
                className={`chip ${active ? "!border-ink !text-ink" : ""}`}
              >
                {category.name}
                {category.name_ne && (
                  <span className="text-stone">{category.name_ne}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={submitting}
          className="btn btn-primary w-full sm:w-auto"
        >
          {submitting && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          Enter the board
        </button>
        <button
          type="button"
          onClick={() => router.push("/home")}
          disabled={submitting}
          className="text-sm font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
        >
          Skip for now
        </button>
      </div>
    </form>
  );
}
