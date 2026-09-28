"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import imageCompression from "browser-image-compression";
import {
  ImagePlus,
  LocateFixed,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  createPoster,
  updatePoster,
  type CreatePosterInput,
} from "@/lib/actions/posters";
import { formatDateTime } from "@/lib/format";
import { imageUrl } from "@/lib/image";

import { CategoryIcon } from "./category-icon";

export type CategoryOption = {
  id: string;
  name: string;
  name_ne: string | null;
  icon: string | null;
  color: string | null;
};

/** Everything the composer needs to prefill when revising an own notice. */
export type EditPosterData = {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  imagePaths: string[];
  imageWidth: number | null;
  imageHeight: number | null;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
  locationPrivacy: "exact" | "approximate" | "area";
  city: string | null;
  municipality: string | null;
  area: string | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  contactUrl: string | null;
  visibility: "public" | "unlisted";
  expiresAt: string | null;
};

type Props = {
  categories: CategoryOption[];
  defaults: {
    city: string;
    municipality: string;
    area: string;
  };
  /** Present = edit mode: fields prefill from this notice and submit to updatePoster. */
  edit?: EditPosterData;
};

type Uploaded = {
  path: string;
  width: number | null;
  height: number | null;
};

type PhotoItem = {
  key: string;
  previewUrl: string;
  path: string | null;
  width: number | null;
  height: number | null;
  file: File | null;
  status: "uploading" | "done" | "error";
};

const MAX_PHOTOS = 8;

const INPUT =
  "w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30";

const LABEL =
  "mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone";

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

async function readDimensions(
  blob: Blob,
): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    return null;
  }
}

/**
 * Publish flow: compress each photo client-side -> POST /api/upload
 * (magic-byte checked) -> createPoster with the returned paths. Uploads retry
 * twice with backoff; failures show a per-photo Retry button.
 */
export function PosterComposer({ categories, defaults, edit }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(edit?.title ?? "");
  const [description, setDescription] = useState(edit?.description ?? "");
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? "");
  const [city, setCity] = useState(edit?.city ?? defaults.city);
  const [municipality, setMunicipality] = useState(
    edit?.municipality ?? defaults.municipality,
  );
  const [area, setArea] = useState(edit?.area ?? defaults.area);
  const [locationLabel, setLocationLabel] = useState(edit?.locationLabel ?? "");
  const [lat, setLat] = useState<number | null>(edit?.lat ?? null);
  const [lng, setLng] = useState<number | null>(edit?.lng ?? null);
  const [locating, setLocating] = useState(false);
  const [privacy, setPrivacy] = useState<"exact" | "approximate" | "area">(
    edit?.locationPrivacy ?? "area",
  );
  const [phone, setPhone] = useState(edit?.contactPhone ?? "");
  const [whatsapp, setWhatsapp] = useState(edit?.contactWhatsapp ?? "");
  const [url, setUrl] = useState(edit?.contactUrl ?? "");
  const [visibility, setVisibility] = useState<"public" | "unlisted">(
    edit?.visibility ?? "public",
  );
  // 0 = "leave expiry as is" (edit mode default); create mode starts at 30.
  const [expiresInDays, setExpiresInDays] = useState(edit ? 0 : 30);

  const [photos, setPhotos] = useState<PhotoItem[]>(() =>
    (edit?.imagePaths ?? []).map((path, index) => ({
      key: `edit-${index}`,
      previewUrl: imageUrl("posters", path),
      path,
      width: index === 0 ? edit?.imageWidth ?? null : null,
      height: index === 0 ? edit?.imageHeight ?? null : null,
      file: null,
      status: "done" as const,
    })),
  );
  const [submitting, setSubmitting] = useState(false);
  const uploading = photos.some((photo) => photo.status === "uploading");
  const hasFailedPhotos = photos.some((photo) => photo.status === "error");

  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  });
  useEffect(() => {
    return () => {
      for (const photo of photosRef.current) {
        if (photo.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(photo.previewUrl);
        }
      }
    };
  }, []);

  async function uploadOnce(file: File): Promise<Uploaded> {
    const compressed = await imageCompression(file, {
      maxSizeMB: 3,
      maxWidthOrHeight: 1600,
      useWebWorker: true,
    });
    const dims = await readDimensions(compressed);

    const body = new FormData();
    body.set("bucket", "posters");
    body.set("file", compressed, compressed.name || "poster-upload");
    const response = await fetch("/api/upload", { method: "POST", body });
    const payload = (await response.json().catch(() => ({}))) as {
      path?: string;
      error?: string;
    };
    if (!response.ok || !payload.path) {
      throw new Error(payload.error ?? "upload_failed");
    }
    return {
      path: payload.path,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  }

  async function uploadPhoto(key: string, file: File) {
    const delays = [0, 400, 800];
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
      try {
        const result = await uploadOnce(file);
        setPhotos((current) =>
          current.map((photo) =>
            photo.key === key
              ? {
                  ...photo,
                  path: result.path,
                  width: result.width,
                  height: result.height,
                  file: null,
                  status: "done" as const,
                }
              : photo,
          ),
        );
        return;
      } catch {
        // fall through to the next retry
      }
    }
    setPhotos((current) =>
      current.map((photo) =>
        photo.key === key ? { ...photo, status: "error" as const } : photo,
      ),
    );
  }

  function onPickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error(`A notice can carry up to ${MAX_PHOTOS} photos.`);
      return;
    }
    const accepted = files.slice(0, room);
    if (accepted.length < files.length) {
      toast.error(
        `A notice can carry up to ${MAX_PHOTOS} photos — extra picks were skipped.`,
      );
    }
    const added: PhotoItem[] = accepted.map((file) => ({
      key: crypto.randomUUID(),
      previewUrl: URL.createObjectURL(file),
      path: null,
      width: null,
      height: null,
      file,
      status: "uploading",
    }));
    setPhotos((current) => [...current, ...added]);
    for (const photo of added) {
      if (photo.file) void uploadPhoto(photo.key, photo.file);
    }
  }

  function removePhoto(key: string) {
    const target = photos.find((photo) => photo.key === key);
    if (target?.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setPhotos((current) => current.filter((photo) => photo.key !== key));
  }

  function retryPhoto(key: string) {
    const target = photos.find((photo) => photo.key === key);
    if (!target?.file) return;
    setPhotos((current) =>
      current.map((photo) =>
        photo.key === key
          ? { ...photo, status: "uploading" as const }
          : photo,
      ),
    );
    void uploadPhoto(key, target.file);
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      toast.error("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude);
        setLng(position.coords.longitude);
        setLocating(false);
        toast.success("Location attached");
      },
      () => {
        setLocating(false);
        toast.error("Could not read your location. You can still add a place.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60_000 },
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const missing: string[] = [];
    if (title.trim().length < 3) missing.push("a title");
    if (!categoryId) missing.push("a category");
    if (uploading) missing.push("the photos to finish uploading");
    if (missing.length > 0) {
      toast.error(`Please add ${missing.join(", ")} first.`);
      return;
    }
    if (hasFailedPhotos) {
      toast.error("Some photos failed to upload — retry or remove them.");
      return;
    }

    setSubmitting(true);
    try {
      const readyPhotos = photos.filter(
        (photo): photo is PhotoItem & { path: string } =>
          photo.status === "done" && photo.path !== null,
      );
      const payload: CreatePosterInput = {
        title: title.trim(),
        description: description.trim() || undefined,
        categoryId,
        imagePaths: readyPhotos.length
          ? readyPhotos.map((photo) => photo.path)
          : undefined,
        imageWidth: readyPhotos[0]?.width ?? undefined,
        imageHeight: readyPhotos[0]?.height ?? undefined,
        lat: lat ?? undefined,
        lng: lng ?? undefined,
        locationLabel: locationLabel.trim() || undefined,
        locationPrivacy: privacy,
        city: city.trim() || undefined,
        municipality: municipality.trim() || undefined,
        area: area.trim() || undefined,
        contactPhone: phone.trim() || undefined,
        contactWhatsapp: whatsapp.trim() || undefined,
        contactUrl: url.trim() || undefined,
        visibility,
        // 0 means "leave expiry as is" — omit the key so the column is untouched.
        expiresInDays: expiresInDays > 0 ? expiresInDays : undefined,
      };
      const result = edit
        ? await updatePoster(edit.id, payload)
        : await createPoster(payload);

      if (result.ok) {
        toast.success(edit ? "Changes saved" : "Poster published");
        router.push(`/poster/${result.posterId}`);
        router.refresh();
        return;
      }

      const messages: Record<string, string> = {
        rate_limited:
          "You have reached today's posting limit (20 per day). Try again tomorrow.",
        invalid_category: "Pick one of the available categories.",
        invalid_image: "Those photos were not uploaded from this device.",
        not_found: "That notice is no longer on the wall.",
        bad_id: "That notice is not available.",
      };
      toast.error(
        messages[result.error] ??
          (edit
            ? "Could not save your changes. Try again."
            : "Could not publish your poster. Try again."),
      );
      setSubmitting(false);
    } catch {
      toast.error(
        edit
          ? "Could not save your changes. Try again."
          : "Could not publish your poster. Try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Section title="The notice" hint="What is it, in one line?">
        <div>
          <label htmlFor="poster-title" className={LABEL}>
            Title
          </label>
          <input
            id="poster-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Two-bedroom flat near Ratna Park"
            maxLength={120}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="poster-description" className={LABEL}>
            Details
          </label>
          <textarea
            id="poster-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Dates, timings, contact hours — anything people need to know."
            maxLength={4000}
            rows={5}
            className={`${INPUT} resize-y`}
          />
        </div>

        <div>
          <p className={LABEL}>Category</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => {
              const active = categoryId === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setCategoryId(category.id)}
                  aria-pressed={active}
                  className={`chip ${active ? "!border-ink !text-ink" : ""}`}
                  style={
                    active && category.color
                      ? { borderColor: category.color }
                      : undefined
                  }
                >
                  <CategoryIcon name={category.icon} className="h-3.5 w-3.5 shrink-0" />
                  {category.name}
                  {category.name_ne && (
                    <span className="text-stone">{category.name_ne}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section
        title="Photos"
        hint={`Optional. Up to ${MAX_PHOTOS}, compressed on your device before they are uploaded.`}
      >
        {photos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo, index) => (
              <div
                key={photo.key}
                className="relative overflow-hidden rounded-md border border-line bg-wall"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.previewUrl}
                  alt={`Poster photo ${index + 1}`}
                  className="aspect-[3/2] w-full object-cover"
                />
                {index === 0 && (
                  <span className="absolute left-2 top-2 border border-line-strong bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink">
                    Cover
                  </span>
                )}
                <div className="absolute right-2 top-2">
                  <button
                    type="button"
                    onClick={() => removePhoto(photo.key)}
                    aria-label={`Remove photo ${index + 1}`}
                    className="flex h-8 w-8 items-center justify-center border border-line-strong bg-card text-ink hover:border-ink"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                {photo.status === "uploading" && (
                  <div className="absolute inset-0 flex items-center justify-center bg-card/70">
                    <Loader2
                      className="h-6 w-6 animate-spin text-crimson"
                      aria-hidden
                    />
                  </div>
                )}
                {photo.status === "error" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/90 p-4 text-center">
                    <p className="text-sm text-ink-soft">
                      Upload failed. Check your connection and try again.
                    </p>
                    <button
                      type="button"
                      onClick={() => retryPhoto(photo.key)}
                      className="btn btn-ghost"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden />
                      Retry upload
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line-strong bg-wall px-6 py-10 text-ink-soft transition-colors hover:border-ink hover:text-ink"
          >
            <ImagePlus className="h-6 w-6" aria-hidden />
            <span className="text-sm font-semibold">Add photos</span>
            <span className="text-xs">
              JPEG, PNG, WebP or AVIF — up to {MAX_PHOTOS} photos, 8 MB each
            </span>
          </button>
        )}
        {photos.length > 0 && photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-wall px-4 py-3 text-sm font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink"
          >
            <ImagePlus className="h-4 w-4" aria-hidden />
            Add more photos ({MAX_PHOTOS - photos.length} left)
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={onPickFile}
          className="hidden"
        />
        {photos.length > 0 &&
          photos.every((photo) => photo.status === "done") && (
            <p className="text-xs text-moss">
              {`Ready — ${photos.length} photo${photos.length === 1 ? "" : "s"}.`}
            </p>
          )}
      </Section>

      <Section
        title="Place"
        hint="Attach a point only if it helps people find this. Your exact location is never stored with the poster."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="poster-city" className={LABEL}>
              City
            </label>
            <input
              id="poster-city"
              type="text"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="poster-municipality" className={LABEL}>
              Municipality
            </label>
            <input
              id="poster-municipality"
              type="text"
              value={municipality}
              onChange={(event) => setMunicipality(event.target.value)}
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="poster-area" className={LABEL}>
              Area or neighbourhood
            </label>
            <input
              id="poster-area"
              type="text"
              value={area}
              onChange={(event) => setArea(event.target.value)}
              placeholder="Baneshwar, Kathmandu"
              maxLength={60}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="poster-location-label" className={LABEL}>
              Place name (shown publicly)
            </label>
            <input
              id="poster-location-label"
              type="text"
              value={locationLabel}
              onChange={(event) => setLocationLabel(event.target.value)}
              placeholder="Near Ratna Park"
              maxLength={200}
              className={INPUT}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="btn btn-ghost"
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <LocateFixed className="h-4 w-4" aria-hidden />
            )}
            {lat !== null ? "Location attached" : "Use my location"}
          </button>
          {lat !== null && (
            <button
              type="button"
              onClick={() => {
                setLat(null);
                setLng(null);
              }}
              className="text-sm font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
            >
              Remove point
            </button>
          )}
        </div>

        <div>
          <label htmlFor="poster-privacy" className={LABEL}>
            How precise should the published point be?
          </label>
          <select
            id="poster-privacy"
            value={privacy}
            onChange={(event) =>
              setPrivacy(event.target.value as typeof privacy)
            }
            className={INPUT}
          >
            <option value="area">Rough area (recommended)</option>
            <option value="approximate">About 1 km around the point</option>
            <option value="exact">Exact point</option>
          </select>
          <p className="mt-1.5 text-xs text-stone">
            {lat !== null
              ? "The true point is stored separately; only the redacted version goes on the poster."
              : "Add a point with \u201cUse my location\u201d to control map precision."}
          </p>
        </div>
      </Section>

      <Section
        title="Contact"
        hint="How people reach you. Leave blank to hide."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="poster-phone" className={LABEL}>
              Phone
            </label>
            <input
              id="poster-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="98XXXXXXXX"
              maxLength={30}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="poster-whatsapp" className={LABEL}>
              WhatsApp
            </label>
            <input
              id="poster-whatsapp"
              type="tel"
              value={whatsapp}
              onChange={(event) => setWhatsapp(event.target.value)}
              placeholder="98XXXXXXXX"
              maxLength={30}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="poster-url" className={LABEL}>
              Website or link
            </label>
            <input
              id="poster-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://…"
              maxLength={300}
              className={INPUT}
            />
          </div>
        </div>
      </Section>

      <Section title="Publish" hint="Who sees it, and for how long.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="poster-visibility" className={LABEL}>
              Visibility
            </label>
            <select
              id="poster-visibility"
              value={visibility}
              onChange={(event) =>
                setVisibility(event.target.value as typeof visibility)
              }
              className={INPUT}
            >
              <option value="public">
                On the wall — anyone can see it
              </option>
              <option value="unlisted">Only people with the link</option>
            </select>
          </div>
          <div>
            <label htmlFor="poster-expiry" className={LABEL}>
              Expires after
            </label>
            <select
              id="poster-expiry"
              value={expiresInDays}
              onChange={(event) =>
                setExpiresInDays(Number(event.target.value))
              }
              className={INPUT}
            >
              {edit ? <option value={0}>Leave expiry as is</option> : null}
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
            {edit ? (
              <p className="mt-1.5 text-xs text-stone">
                {edit.expiresAt
                  ? `Currently expires ${formatDateTime(edit.expiresAt).split(",")[0]} — pick a new duration to reset it.`
                  : "This notice has no expiry; leave as is to keep it that way."}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={submitting || uploading}
            className="btn btn-primary w-full sm:w-auto"
          >
            {submitting && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            )}
            {edit ? "Save changes" : "Publish poster"}
          </button>
          <button
            type="button"
            onClick={() =>
              router.push(edit ? `/poster/${edit.id}` : "/home")
            }
            disabled={submitting}
            className="text-sm font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
          >
            Cancel
          </button>
        </div>
      </Section>
    </form>
  );
}
