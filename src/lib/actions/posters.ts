"use server";

import { z } from "zod";

import { fail, isUuid, requireAuth, type ActionResult } from "@/lib/auth";
import type { Database } from "@/lib/supabase/database.types";

type PosterUpdate = Database["public"]["Tables"]["posters"]["Update"];

const createPosterSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Give your notice a title of at least 3 characters.")
    .max(120, "Titles are capped at 120 characters."),
  description: z
    .string()
    .trim()
    .max(4000, "Keep the description under 4000 characters.")
    .optional(),
  categoryId: z.uuid("Pick a category."),
  imagePaths: z
    .array(z.string().trim().max(300))
    .max(8, "A notice can carry up to 8 photos.")
    .optional(),
  imageWidth: z.number().int().min(1).max(20000).optional(),
  imageHeight: z.number().int().min(1).max(20000).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationLabel: z.string().trim().max(200).optional(),
  locationPrivacy: z.enum(["exact", "approximate", "area"]),
  city: z.string().trim().max(60).optional(),
  municipality: z.string().trim().max(60).optional(),
  area: z.string().trim().max(60).optional(),
  contactPhone: z.string().trim().max(30).optional(),
  contactWhatsapp: z.string().trim().max(30).optional(),
  contactUrl: z.string().trim().max(300).optional(),
  visibility: z.enum(["public", "unlisted"]),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export type CreatePosterInput = z.input<typeof createPosterSchema>;

/**
 * Publish a poster. Counter columns and the location-redaction write are
 * trigger-owned; this only supplies content fields. The DB raises
 * `rate_limited` (20/day) — mapped to a friendly error here.
 */
export async function createPoster(
  input: CreatePosterInput,
): Promise<ActionResult<{ posterId: string }>> {
  const session = await requireAuth();

  const parsed = createPosterSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid");
  }
  const v = parsed.data;
  const imagePaths = [...new Set(v.imagePaths ?? [])];

  if (imagePaths.some((path) => !path.startsWith(`${session.userId}/`))) {
    return fail("invalid_image");
  }

  const { data, error } = await session.supabase
    .from("posters")
    .insert({
      creator_id: session.userId,
      title: v.title,
      description: v.description ?? "",
      category_id: v.categoryId,
      image_path: imagePaths[0] ?? null,
      image_paths: imagePaths,
      image_width: v.imageWidth ?? null,
      image_height: v.imageHeight ?? null,
      lat: v.lat ?? null,
      lng: v.lng ?? null,
      location_label: v.locationLabel || null,
      location_privacy: v.locationPrivacy,
      city: v.city || null,
      municipality: v.municipality || null,
      area: v.area || null,
      contact_phone: v.contactPhone || null,
      contact_whatsapp: v.contactWhatsapp || null,
      contact_url: v.contactUrl || null,
      visibility: v.visibility,
      expires_at: v.expiresInDays
        ? new Date(Date.now() + v.expiresInDays * 86_400_000).toISOString()
        : null,
      status: "active",
      published_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error) {
    if (error.message.includes("rate_limited")) return fail("rate_limited");
    if (error.code === "23503") return fail("invalid_category");
    return fail("error");
  }

  return { ok: true, posterId: data.id };
}

/**
 * Update one's own poster. Ownership is enforced twice — the RLS `posters_
 * update` policy and an explicit `creator_id` filter — and the BEFORE UPDATE
 * trigger keeps counters, creator and published_at frozen while the
 * location trigger re-redacts any moved point. An omitted `expiresInDays`
 * leaves the current expiry untouched; the edit form only sends it when the
 * reader deliberately changed the select.
 */
export async function updatePoster(
  posterId: string,
  input: CreatePosterInput,
): Promise<ActionResult<{ posterId: string }>> {
  const session = await requireAuth();

  if (!isUuid(posterId)) return fail("bad_id");

  const parsed = createPosterSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid");
  }
  const v = parsed.data;
  const imagePaths = [...new Set(v.imagePaths ?? [])];

  if (imagePaths.some((path) => !path.startsWith(`${session.userId}/`))) {
    return fail("invalid_image");
  }

  const patch: PosterUpdate = {
    title: v.title,
    description: v.description ?? "",
    category_id: v.categoryId,
    image_path: imagePaths[0] ?? null,
    image_paths: imagePaths,
    image_width: v.imageWidth ?? null,
    image_height: v.imageHeight ?? null,
    lat: v.lat ?? null,
    lng: v.lng ?? null,
    location_label: v.locationLabel || null,
    location_privacy: v.locationPrivacy,
    city: v.city || null,
    municipality: v.municipality || null,
    area: v.area || null,
    contact_phone: v.contactPhone || null,
    contact_whatsapp: v.contactWhatsapp || null,
    contact_url: v.contactUrl || null,
    visibility: v.visibility,
  };
  if (v.expiresInDays !== undefined) {
    patch.expires_at = new Date(
      Date.now() + v.expiresInDays * 86_400_000,
    ).toISOString();
  }

  const { data, error } = await session.supabase
    .from("posters")
    .update(patch)
    .eq("id", posterId)
    .eq("creator_id", session.userId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23503") return fail("invalid_category");
    return fail("error");
  }
  if (!data) return fail("not_found");

  return { ok: true, posterId: data.id };
}

/**
 * Hard-delete one's own poster (RLS `posters_delete`: owner or admin; child
 * rows cascade). A missing or foreign row reads back as `not_found` instead
 * of an error, so the wall can drop the card either way.
 */
export async function deletePoster(posterId: string): Promise<ActionResult> {
  const session = await requireAuth();

  if (!isUuid(posterId)) return fail("bad_id");

  const { data, error } = await session.supabase
    .from("posters")
    .delete()
    .eq("id", posterId)
    .eq("creator_id", session.userId)
    .select("id")
    .maybeSingle();

  if (error) return fail("error");
  if (!data) return fail("not_found");

  return { ok: true };
}
