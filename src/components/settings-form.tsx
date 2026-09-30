"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import imageCompression from "browser-image-compression";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  changePassword,
  removeAvatar,
  saveSettings,
  setAvatar,
  type SettingsInput,
} from "@/lib/actions/settings";
import { resolveAvatar } from "@/lib/image";

type Props = {
  email: string;
  avatarUrl: string | null;
  defaults: {
    fullName: string;
    bio: string;
    city: string;
    municipality: string;
    area: string;
    showPhone: boolean;
    allowMessagesFrom: "everyone" | "following" | "nobody";
  };
};

const INPUT =
  "w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30";

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="notice space-y-4 p-6 sm:p-7">
      <header>
        <h2 className="font-display text-xl text-ink">{title}</h2>
        {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

/**
 * Profile + privacy save through one "Save settings" submit; the photo and
 * password sections carry their own buttons (no nested forms — the whole
 * page is one <form>, and those buttons are type="button").
 */
export function SettingsForm({ email, avatarUrl, defaults }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    fullName: defaults.fullName,
    bio: defaults.bio,
    city: defaults.city,
    municipality: defaults.municipality,
    area: defaults.area,
  });
  const [showPhone, setShowPhone] = useState(defaults.showPhone);
  const [allowMessagesFrom, setAllowMessagesFrom] = useState(
    defaults.allowMessagesFrom,
  );
  const [saving, setSaving] = useState(false);

  const [avatarSrc, setAvatarSrc] = useState(() => resolveAvatar(avatarUrl));
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  function setField(
    key: keyof typeof form,
    value: string,
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    const payload: SettingsInput = {
      ...form,
      showPhone,
      allowMessagesFrom,
    };
    const result = await saveSettings(payload);
    setSaving(false);

    if (result.ok) {
      toast.success("Settings saved");
      router.refresh();
    } else {
      toast.error("Could not save settings. Please try again.");
    }
  }

  async function onPickAvatar(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setAvatarBusy(true);
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 1,
        maxWidthOrHeight: 512,
        useWebWorker: true,
      });
      const body = new FormData();
      body.set("bucket", "avatars");
      body.set("file", compressed, compressed.name || "avatar");
      const response = await fetch("/api/upload", {
        method: "POST",
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        path?: string;
        error?: string;
      };
      if (!response.ok || !payload.path) {
        throw new Error(payload.error ?? "upload_failed");
      }
      const saved = await setAvatar(payload.path);
      if (!saved.ok) throw new Error(saved.error);
      setAvatarSrc(resolveAvatar(payload.path));
      toast.success("Photo updated");
      router.refresh();
    } catch {
      toast.error(
        "Could not upload that photo. Try a JPG, PNG or WebP under 2 MB.",
      );
    } finally {
      setAvatarBusy(false);
    }
  }

  async function onRemoveAvatar() {
    setAvatarBusy(true);
    const result = await removeAvatar();
    setAvatarBusy(false);
    if (result.ok) {
      setAvatarSrc(null);
      toast.success("Photo removed");
      router.refresh();
    } else {
      toast.error("Could not remove the photo. Please try again.");
    }
  }

  async function onChangePassword() {
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("Use at least 8 characters.");
      return;
    }
    setPasswordBusy(true);
    const result = await changePassword({
      password: newPassword,
      confirm: confirmPassword,
    });
    setPasswordBusy(false);
    if (result.ok) {
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } else {
      toast.error(result.error);
    }
  }

  function blockEnter(
    event: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === "Enter") event.preventDefault();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Section title="Profile" hint="How you appear on the wall.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              value={form.fullName}
              onChange={(event) => setField("fullName", event.target.value)}
              maxLength={80}
              className={INPUT}
            />
          </div>
          <div>
            <label
              htmlFor="settings-city"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              City
            </label>
            <input
              id="settings-city"
              type="text"
              value={form.city}
              onChange={(event) => setField("city", event.target.value)}
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label
              htmlFor="settings-municipality"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Municipality
            </label>
            <input
              id="settings-municipality"
              type="text"
              value={form.municipality}
              onChange={(event) =>
                setField("municipality", event.target.value)
              }
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label
              htmlFor="settings-area"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Area or neighbourhood
            </label>
            <input
              id="settings-area"
              type="text"
              value={form.area}
              onChange={(event) => setField("area", event.target.value)}
              maxLength={60}
              className={INPUT}
            />
          </div>
        </div>
        <div>
          <label
            htmlFor="settings-bio"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
          >
            Bio
          </label>
          <textarea
            id="settings-bio"
            value={form.bio}
            onChange={(event) => setField("bio", event.target.value)}
            maxLength={300}
            rows={3}
            placeholder="Shopkeeper in Baneshwar. Lost-and-found regular."
            className={INPUT}
          />
          <p className="mt-1 text-right text-xs text-stone">
            {form.bio.length}/300
          </p>
        </div>
      </Section>

      <Section
        title="Photo"
        hint="A face or a shop sign helps neighbours recognise you."
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-wall font-display text-3xl text-ink-soft">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              form.fullName.trim().charAt(0).toUpperCase() || "?"
            )}
          </div>

          <div className="flex flex-col items-start gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => fileRef.current?.click()}
                disabled={avatarBusy}
              >
                {avatarBusy && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {avatarSrc ? "Change photo" : "Add a photo"}
              </button>
              {avatarSrc ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={onRemoveAvatar}
                  disabled={avatarBusy}
                >
                  Remove
                </button>
              ) : null}
            </div>
            <p className="text-xs text-stone">JPG, PNG or WebP — up to 2 MB.</p>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              aria-label="Choose a profile photo"
              onChange={onPickAvatar}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Privacy"
        hint="Decide who sees your number and who can start a chat."
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-ink">Show my phone</p>
            <p className="text-sm text-ink-soft">
              Your number appears on notices you publish.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showPhone}
            aria-label="Show my phone"
            onClick={() => setShowPhone((value) => !value)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              showPhone ? "bg-crimson" : "bg-line-strong"
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                showPhone ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>

        <div>
          <label
            htmlFor="settings-messages"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
          >
            Who can message you
          </label>
          <select
            id="settings-messages"
            value={allowMessagesFrom}
            onChange={(event) =>
              setAllowMessagesFrom(
                event.target.value as Props["defaults"]["allowMessagesFrom"],
              )
            }
            className={INPUT}
          >
            <option value="everyone">Everyone</option>
            <option value="following">People I follow</option>
            <option value="nobody">No one</option>
          </select>
        </div>
      </Section>

      <Section title="Password" hint="At least 8 characters.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-new-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              New password
            </label>
            <input
              id="settings-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              onKeyDown={blockEnter}
              maxLength={72}
              className={INPUT}
            />
          </div>
          <div>
            <label
              htmlFor="settings-confirm-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone"
            >
              Confirm password
            </label>
            <input
              id="settings-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              onKeyDown={blockEnter}
              maxLength={72}
              className={INPUT}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onChangePassword}
            disabled={passwordBusy || !newPassword || !confirmPassword}
          >
            {passwordBusy && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            Update password
          </button>
        </div>
      </Section>

      <Section title="Account">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-stone">
            Email
          </p>
          <p className="mono mt-1 text-sm text-ink">{email}</p>
        </div>
        <Link
          href="/onboarding"
          className="inline-block text-sm font-semibold text-crimson underline-offset-2 hover:underline"
        >
          Edit your setup and interests
        </Link>
      </Section>

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          Save settings
        </button>
      </div>
    </form>
  );
}
