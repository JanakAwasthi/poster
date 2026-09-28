"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  submitApplication,
  type ApplicationInput,
} from "@/lib/actions/applications";

type Props = {
  defaults: {
    fullName: string;
    city: string;
    municipality: string;
  };
};

const INPUT =
  "w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30";

const LABEL =
  "mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone";

const MESSAGES: Record<string, string> = {
  pending: "You already have an application in review.",
  rate_limited:
    "You have reached the application limit (3 per day). Try again tomorrow.",
  already_contributor: "You are already approved to post.",
};

/**
 * Plain controlled form (matches SettingsForm): one submit round-trip, all
 * validation enforced again on the server.
 */
export function ApplicationForm({ defaults }: Props) {
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: defaults.fullName,
    phone: "",
    city: defaults.city,
    municipality: defaults.municipality,
    organization: "",
    occupation: "",
    reason: "",
    publicInfo: "",
  });
  const [submitting, setSubmitting] = useState(false);

  function setField(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);

    const payload: ApplicationInput = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      city: form.city.trim(),
      municipality: form.municipality.trim(),
      organization: form.organization.trim() || undefined,
      occupation: form.occupation.trim() || undefined,
      reason: form.reason.trim(),
      publicInfo: form.publicInfo.trim() || undefined,
    };
    try {
      const result = await submitApplication(payload);
      if (result.ok) {
        toast.success("Application submitted");
        router.refresh();
        return;
      }
      toast.error(
        MESSAGES[result.error] ??
          "Could not submit your application. Try again.",
      );
    } catch {
      toast.error("Could not submit your application. Try again.");
    }
    setSubmitting(false);
  }

  return (
    <form onSubmit={onSubmit} className="notice space-y-5 p-6 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="application-name" className={LABEL}>
            Full name
          </label>
          <input
            id="application-name"
            type="text"
            autoComplete="name"
            value={form.fullName}
            onChange={(event) => setField("fullName", event.target.value)}
            maxLength={80}
            required
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="application-phone" className={LABEL}>
            Phone
          </label>
          <input
            id="application-phone"
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={(event) => setField("phone", event.target.value)}
            placeholder="98XXXXXXXX"
            maxLength={30}
            required
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="application-city" className={LABEL}>
            City
          </label>
          <input
            id="application-city"
            type="text"
            value={form.city}
            onChange={(event) => setField("city", event.target.value)}
            maxLength={60}
            required
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="application-municipality" className={LABEL}>
            Municipality
          </label>
          <input
            id="application-municipality"
            type="text"
            value={form.municipality}
            onChange={(event) => setField("municipality", event.target.value)}
            maxLength={60}
            required
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="application-organization" className={LABEL}>
            Organization (optional)
          </label>
          <input
            id="application-organization"
            type="text"
            value={form.organization}
            onChange={(event) => setField("organization", event.target.value)}
            maxLength={100}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="application-occupation" className={LABEL}>
            Occupation (optional)
          </label>
          <input
            id="application-occupation"
            type="text"
            value={form.occupation}
            onChange={(event) => setField("occupation", event.target.value)}
            maxLength={100}
            className={INPUT}
          />
        </div>
      </div>

      <div>
        <label htmlFor="application-reason" className={LABEL}>
          Why do you want to post?
        </label>
        <textarea
          id="application-reason"
          value={form.reason}
          onChange={(event) => setField("reason", event.target.value)}
          placeholder="What kinds of notices will you share, and for which community?"
          maxLength={1000}
          rows={4}
          required
          className={`${INPUT} resize-y`}
        />
      </div>

      <div>
        <label htmlFor="application-public-info" className={LABEL}>
          Anything reviewers should know? (optional)
        </label>
        <input
          id="application-public-info"
          type="text"
          value={form.publicInfo}
          onChange={(event) => setField("publicInfo", event.target.value)}
          maxLength={500}
          className={INPUT}
        />
      </div>

      <button type="submit" disabled={submitting} className="btn btn-primary">
        {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        Submit application
      </button>
    </form>
  );
}
