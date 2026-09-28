import { notFound } from "next/navigation";

import {
  PosterComposer,
  type CategoryOption,
  type EditPosterData,
} from "@/components/poster-composer";
import { isUuid, requireAuth } from "@/lib/auth";

type SearchParams = Promise<{ edit?: string }>;

export default async function CreatePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await requireAuth();
  const params = await searchParams;
  const editId =
    typeof params.edit === "string" && isUuid(params.edit) ? params.edit : null;

  const [categoryResult, prefsResult] = await Promise.all([
    session.supabase
      .from("categories")
      .select("id, name, name_ne, icon, color")
      .order("sort_order"),
    session.supabase
      .from("user_preferences")
      .select("city, municipality, area")
      .eq("user_id", session.userId)
      .maybeSingle(),
  ]);

  // Editing: load the own notice to prefill from. RLS already restricts the
  // select to one's own rows; the explicit creator filter makes a foreign
  // id a straight 404 instead of a silent empty prefill.
  let edit: EditPosterData | null = null;
  if (editId) {
    const { data } = await session.supabase
      .from("posters")
      .select(
        "id, title, description, category_id, image_path, image_width, image_height, image_paths, lat, lng, location_label, location_privacy, city, municipality, area, contact_phone, contact_whatsapp, contact_url, visibility, expires_at",
      )
      .eq("id", editId)
      .eq("creator_id", session.userId)
      .maybeSingle();

    if (!data) notFound();
    edit = {
      id: data.id,
      title: data.title,
      description: data.description ?? "",
      categoryId: data.category_id,
      imagePaths: data.image_paths?.length
        ? data.image_paths
        : data.image_path
          ? [data.image_path]
          : [],
      imageWidth: data.image_width,
      imageHeight: data.image_height,
      lat: data.lat,
      lng: data.lng,
      locationLabel: data.location_label,
      locationPrivacy: data.location_privacy,
      city: data.city,
      municipality: data.municipality,
      area: data.area,
      contactPhone: data.contact_phone,
      contactWhatsapp: data.contact_whatsapp,
      contactUrl: data.contact_url,
      visibility: data.visibility,
      expiresAt: data.expires_at,
    };
  }

  const categories = (categoryResult.data ?? []) as CategoryOption[];
  const prefs = prefsResult.data;
  const defaults = {
    city: prefs?.city ?? session.profile?.city ?? "",
    municipality: prefs?.municipality ?? session.profile?.municipality ?? "",
    area: prefs?.area ?? session.profile?.area ?? "",
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="eyebrow">{edit ? "Edit notice" : "New poster"}</p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">
          {edit ? "Revise your notice" : "Pin something to the wall"}
        </h1>
        <p className="mt-2 text-ink-soft">
          {edit
            ? "Update the details below — changes go live on the wall right away."
            : "Notices, jobs, rentals, lost & found — clear and local beats long and clever."}
        </p>
      </header>
      <PosterComposer
        categories={categories}
        defaults={defaults}
        edit={edit ?? undefined}
      />
    </main>
  );
}
