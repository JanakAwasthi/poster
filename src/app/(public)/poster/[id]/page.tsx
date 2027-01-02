import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, Eye, MapPin } from "lucide-react";
import { cache } from "react";

import { getViewer, isUuid } from "@/lib/auth";
import {
  attachCommentLikes,
  buildThreads,
  COMMENT_COLUMNS,
  COMMENT_PAGE_SIZE,
  type CommentThread,
  type CommentView,
} from "@/lib/comments";
import { CommentsSection } from "@/components/comments-section";
import { CategoryIcon } from "@/components/category-icon";
import { ContactBar } from "@/components/contact-bar";
import { MessageButton } from "@/components/message-button";
import { PosterActions } from "@/components/poster-actions";
import { PosterMap } from "@/components/poster-map";
import { ReportButton } from "@/components/report-dialog";
import { ViewTracker } from "@/components/view-tracker";
import { clampText, compactCount, formatDateTime, placeLabel, relativeTime } from "@/lib/format";
import { imageUrl } from "@/lib/image";
import type { FeedCategory, FeedCreator } from "@/lib/feed";

type PageProps = { params: Promise<{ id: string }> };

// Flat columns only: creator/category are fetched separately in loadPoster.
// PostgREST embeds into `profiles` fail for signed-out viewers (the anon
// role holds no SELECT grant on profiles), and a public notice must never
// 500 because its author row could not be joined.
const POSTER_COLUMNS = `
  id, creator_id, category_id, title, description, custom_category, tags,
  image_path, image_width, image_height, image_paths,
  lat, lng, location_label, city, municipality, area,
  contact_phone, contact_whatsapp, contact_url,
  visibility, status, expires_at, published_at,
  created_at, updated_at,
  like_count, comment_count, save_count, view_count, share_count
`.replace(/\s+/g, " ");

type DetailPoster = {
  id: string;
  creator_id: string;
  category_id: string;
  title: string;
  description: string;
  custom_category: string | null;
  tags: string[];
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  image_paths: string[] | null;
  lat: number | null;
  lng: number | null;
  location_label: string | null;
  city: string | null;
  municipality: string | null;
  area: string | null;
  contact_phone: string | null;
  contact_whatsapp: string | null;
  contact_url: string | null;
  visibility: string;
  status: string;
  expires_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  like_count: number;
  comment_count: number;
  save_count: number;
  view_count: number;
  share_count: number;
  creator: FeedCreator | null;
  category: FeedCategory | null;
};

type DetailResult = {
  poster: DetailPoster;
  liked: boolean;
  saved: boolean;
  threads: CommentThread[];
  viewerId: string | null;
  /** Evaluated in the loader: render itself must stay pure (no `Date.now`). */
  expired: boolean;
};

/**
 * One request's worth of detail data, shared between `generateMetadata` and
 * the page. Row-level security is the visibility filter: a hidden, expired,
 * or blocked poster simply comes back as zero rows and the page 404s.
 */
const loadPoster = cache(
  async (id: string): Promise<DetailResult | null> => {
    const viewer = await getViewer();

    const { data, error } = await viewer.supabase
      .from("posters")
      .select(POSTER_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    if (!data) return null;
    const poster = data as unknown as DetailPoster;

    // Flat creator/category reads (see POSTER_COLUMNS note): a missing
    // grant or row degrades to the name-less fallbacks, never a 500.
    const [creatorRes, categoryRes] = await Promise.all([
      viewer.supabase
        .from("profiles")
        .select("id, username, full_name, avatar_url, is_verified")
        .eq("id", poster.creator_id)
        .maybeSingle(),
      viewer.supabase
        .from("categories")
        .select("id, slug, name, icon, color")
        .eq("id", poster.category_id)
        .maybeSingle(),
    ]);
    poster.creator =
      (creatorRes.data ?? null) as unknown as FeedCreator | null;
    poster.category =
      (categoryRes.data ?? null) as unknown as FeedCategory | null;

    let liked = false;
    let saved = false;
    if (viewer.userId) {
      const [likes, saves] = await Promise.all([
        viewer.supabase
          .from("poster_likes")
          .select("poster_id", { count: "exact", head: true })
          .eq("poster_id", id)
          .eq("user_id", viewer.userId),
        viewer.supabase
          .from("saved_posters")
          .select("poster_id", { count: "exact", head: true })
          .eq("poster_id", id)
          .eq("user_id", viewer.userId),
      ]);
      liked = (likes.count ?? 0) > 0;
      saved = (saves.count ?? 0) > 0;
    }

    // Two flat queries beat a nested embed here: the embed's own filters and
    // ordering would land in PostgREST's embed grammar, not ours.
    const [roots, replies] = await Promise.all([
      viewer.supabase
        .from("comments")
        .select(COMMENT_COLUMNS)
        .eq("poster_id", id)
        .is("parent_id", null)
        .order("created_at", { ascending: true })
        .limit(COMMENT_PAGE_SIZE),
      viewer.supabase
        .from("comments")
        .select(COMMENT_COLUMNS)
        .eq("poster_id", id)
        .not("parent_id", "is", null)
        .order("created_at", { ascending: true })
        .limit(COMMENT_PAGE_SIZE * 3),
    ]);

    // A comment outage must not take the notice down with it.
    const threads = roots.error
      ? []
      : buildThreads(
          (roots.data ?? []) as unknown as CommentView[],
          (replies.data ?? []) as unknown as CommentView[],
        );
    if (threads.length > 0) {
      await attachCommentLikes(viewer.supabase, viewer.userId, threads);
    }

    return {
      poster,
      liked,
      saved,
      threads,
      viewerId: viewer.userId,
      expired: poster.expires_at
        ? Date.parse(poster.expires_at) < Date.now()
        : false,
    };
  },
);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) return { title: "Notice not found" };

  const data = await loadPoster(id);
  if (!data) return { title: "Notice not found" };

  return {
    title: data.poster.title,
    description: clampText(data.poster.description, 160),
  };
}

export default async function PosterDetailPage({ params }: PageProps) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const data = await loadPoster(id);
  if (!data) notFound();

  const { poster, liked, saved, threads, viewerId, expired } = data;
  const creatorName =
    poster.creator?.full_name || poster.creator?.username || "Someone";
  const place = placeLabel([
    poster.location_label,
    poster.municipality ?? poster.city,
  ]);
  const paragraphs = poster.description
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const categoryName = poster.category?.name ?? poster.custom_category;
  const galleryPaths = poster.image_paths?.length
    ? poster.image_paths
    : poster.image_path
      ? [poster.image_path]
      : [];

  return (
    <main className="shell py-8">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <Link
            href="/home"
            className="inline-flex items-center gap-1.5 text-sm text-stone transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to the wall
          </Link>

          {poster.status !== "active" ? (
            <p className="mt-4 rounded-md border border-line bg-wall px-3 py-2.5 text-sm text-ink-soft">
              This notice is{" "}
              <strong className="font-semibold text-ink">{poster.status}</strong>{" "}
              and is not shown on the wall.
            </p>
          ) : expired ? (
            <p className="mt-4 rounded-md border border-marigold/50 bg-marigold/10 px-3 py-2.5 text-sm text-ink">
              This notice expired {relativeTime(poster.expires_at as string)} — it
              may no longer be valid.
            </p>
          ) : null}

      <article className="notice paste-in mt-4 p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          {categoryName ? (
            <span
              className="chip !py-0.5 !text-xs"
              style={poster.category ? { borderColor: poster.category.color } : undefined}
            >
              {poster.category ? (
                <CategoryIcon name={poster.category.icon} className="h-3.5 w-3.5 shrink-0" />
              ) : null}
              {categoryName}
            </span>
          ) : null}
          <time
            className="mono ml-auto text-stone"
            dateTime={poster.created_at}
            title={formatDateTime(poster.created_at)}
            suppressHydrationWarning
          >
            {relativeTime(poster.created_at)}
          </time>
        </div>

        <h1 className="mt-3 font-display text-3xl leading-tight sm:text-4xl">
          {poster.title}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink-soft">
          <span className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-wall text-[0.7rem] font-semibold text-ink-soft">
              {creatorName.charAt(0).toUpperCase()}
            </span>
            {creatorName}
            {poster.creator?.is_verified ? (
              <span className="text-moss" title="Verified">
                ✓
              </span>
            ) : null}
          </span>
          {place ? (
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
              {place}
            </span>
          ) : null}
          <span className="flex items-center gap-1.5 text-stone">
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="mono">{compactCount(poster.view_count)}</span> views
          </span>
          {poster.published_at ? (
            <span className="flex items-center gap-1.5 text-stone">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              posted {relativeTime(poster.published_at)}
            </span>
          ) : null}
        </div>

        {viewerId !== poster.creator_id ? (
          <div className="mt-4">
            <MessageButton
              targetId={poster.creator_id}
              posterId={poster.id}
              signedIn={viewerId !== null}
            />
          </div>
        ) : null}

        {galleryPaths.length > 0 ? (
          <div className="mt-5 space-y-3">
            <div className="mx-auto max-w-[600px] overflow-hidden rounded-[12px] border border-line bg-wall">
              <Image
                src={imageUrl("posters", galleryPaths[0])}
                alt={poster.title}
                width={poster.image_width ?? 1200}
                height={poster.image_height ?? 800}
                sizes="(max-width: 768px) 100vw, 600px"
                className="h-auto w-full object-contain"
                priority
              />
            </div>
            {galleryPaths.length > 1 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {galleryPaths.slice(1).map((path) => (
                  <div
                    key={path}
                    className="relative aspect-square overflow-hidden border border-line bg-wall"
                  >
                    <Image
                      src={imageUrl("posters", path)}
                      alt={`${poster.title} — photo`}
                      fill
                      sizes="(max-width: 768px) 50vw, 256px"
                      className="object-cover"
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 max-w-[46rem] space-y-4 text-[1.0625rem] leading-relaxed text-ink-soft">
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">
              {paragraph}
            </p>
          ))}
        </div>

        {poster.tags.length > 0 ? (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Tags">
            {poster.tags.map((tag) => (
              <li key={tag} className="mono border border-line px-2.5 py-1 text-stone">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-5">
          <ContactBar
            posterId={poster.id}
            phone={poster.contact_phone}
            whatsapp={poster.contact_whatsapp}
            url={poster.contact_url}
          />
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <PosterActions
            posterId={poster.id}
            title={poster.title}
            liked={liked}
            saved={saved}
            likeCount={poster.like_count}
            saveCount={poster.save_count}
          />
          {viewerId !== null && viewerId !== poster.creator_id ? (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone">
              <ReportButton
                targetType="poster"
                targetId={poster.id}
                label="this notice"
              >
                Report notice
              </ReportButton>
              <ReportButton
                targetType="user"
                targetId={poster.creator_id}
                label={creatorName}
              >
                Report member
              </ReportButton>
            </div>
          ) : null}
        </div>
      </article>

          <div data-reveal className="notice mt-4 p-5 sm:p-6">
            <CommentsSection
              posterId={poster.id}
              signedIn={viewerId !== null}
              viewerId={viewerId}
              initialThreads={threads}
            />
          </div>

          <ViewTracker posterId={poster.id} />
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <section data-reveal className="notice p-5">
            <p className="eyebrow">Location · स्थान</p>
            <p className="mt-2.5 flex items-center gap-2 text-sm font-semibold text-ink">
              <MapPin className="h-4 w-4 shrink-0 text-crimson" aria-hidden />
              {place ?? "Kathmandu, Nepal"}
            </p>

            {poster.lat !== null && poster.lng !== null ? (
              <>
                <div className="mt-3 overflow-hidden border border-line-strong bg-wall">
                  <PosterMap
                    lat={poster.lat}
                    lng={poster.lng}
                    place={place}
                    letter={
                      categoryName?.trim().charAt(0).toUpperCase() || "•"
                    }
                    color={poster.category?.color ?? "#c1121f"}
                  />
                </div>
                <a
                  href={`https://www.google.com/maps?q=${poster.lat},${poster.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost mt-3 w-full justify-center text-sm"
                >
                  Open in maps →
                </a>
              </>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-stone">
                The exact spot stays private on this notice — search the place
                name above to find it on any map.
              </p>
            )}
          </section>

          <section
            data-reveal
            style={{ ["--rd" as string]: "90ms" }}
            className="notice p-5"
          >
            <p className="eyebrow">Pin up yours</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Something happening on your street? The board takes it in under a
              minute.
            </p>
            <Link
              href="/create"
              className="btn btn-primary mt-3.5 w-full justify-center"
            >
              Post a notice
            </Link>
          </section>
        </aside>
      </div>
    </main>
  );
}
