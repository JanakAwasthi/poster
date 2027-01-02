import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays, MapPin, Pencil } from "lucide-react";
import { cache } from "react";

import { getViewer, isUuid } from "@/lib/auth";
import { loadCreatorFeedPage } from "@/lib/actions/feed";
import type { ProfileRow } from "@/lib/db-types";
import { compactCount, formatDateTime } from "@/lib/format";
import { imageUrl } from "@/lib/image";
import { FollowButton } from "@/components/follow-button";
import { MessageButton } from "@/components/message-button";
import { PosterGrid } from "@/components/poster-grid";

type PageProps = { params: Promise<{ id: string }> };

type ProfileResult = {
  profile: ProfileRow;
  viewerId: string | null;
  isFollowing: boolean;
  followerCount: number;
  followingCount: number;
};

/**
 * Resolve by uuid or `@username` (both are routable: the app header links
 * `/profile/{id}`, profile bylines can link `/profile/{username}`).
 * RLS on `profiles` is open select, so an anon viewer reads the same row.
 * follower/following totals are counted live — no trigger maintains the
 * profiles counters, so they are always zero.
 */
const loadProfile = cache(async (id: string): Promise<ProfileResult | null> => {
  const viewer = await getViewer();

  let query = viewer.supabase.from("profiles").select("*");
  query = isUuid(id) ? query.eq("id", id) : query.eq("username", id);
  const { data, error } = await query.maybeSingle();
  // 42501 (anon has no SELECT grant on profiles in some environments) reads
  // as "no such profile" for signed-out viewers instead of a 500.
  if (error && error.code !== "PGRST116" && error.code !== "42501") throw error;
  if (!data) return null;
  const profile = data as ProfileRow;

  const [followers, following] = await Promise.all([
    viewer.supabase
      .from("follows")
      .select("followee_id", { count: "exact", head: true })
      .eq("followee_id", profile.id),
    viewer.supabase
      .from("follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("follower_id", profile.id),
  ]);

  let isFollowing = false;
  if (viewer.userId && viewer.userId !== profile.id) {
    const { count } = await viewer.supabase
      .from("follows")
      .select("followee_id", { count: "exact", head: true })
      .eq("follower_id", viewer.userId)
      .eq("followee_id", profile.id);
    isFollowing = (count ?? 0) > 0;
  }

  return {
    profile,
    viewerId: viewer.userId,
    isFollowing,
    followerCount: followers.count ?? 0,
    followingCount: following.count ?? 0,
  };
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadProfile(id);
  if (!loaded) return { title: "Profile" };
  const name = loaded.profile.full_name || loaded.profile.username;
  return {
    title: `${name} (@${loaded.profile.username})`,
    description: loaded.profile.bio || `Notices posted by ${name}.`,
  };
}

export default async function ProfilePage({ params }: PageProps) {
  const { id } = await params;
  const loaded = await loadProfile(id);
  if (!loaded) notFound();

  const { profile, viewerId, isFollowing, followerCount, followingCount } = loaded;
  const isSelf = viewerId === profile.id;

  const page = await loadCreatorFeedPage(profile.id);

  const displayName = profile.full_name || profile.username || "Profile";
  const initial = displayName.trim().charAt(0).toUpperCase() || "?";
  // avatar_url is either an external URL (Google sign-in) or a private
  // storage path served through /api/image.
  const avatarSrc = !profile.avatar_url
    ? null
    : profile.avatar_url.startsWith("http")
      ? profile.avatar_url
      : imageUrl("avatars", profile.avatar_url);

  const stats: Array<{ label: string; value: number }> = [
    { label: "Notices", value: profile.post_count },
    { label: "Followers", value: followerCount },
    { label: "Following", value: followingCount },
  ];

  return (
    <main className="shell py-8">
      <section data-reveal className="notice max-w-3xl p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-wall font-display text-3xl text-ink-soft">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="font-display text-2xl leading-tight sm:text-3xl">
                {displayName}
              </h1>
              {profile.is_verified ? (
                <BadgeCheck aria-label="Verified" className="h-5 w-5 shrink-0 text-moss" />
              ) : null}
            </div>
            <p className="mono mt-0.5 text-sm text-stone">@{profile.username}</p>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink-soft">
              {profile.city ? (
                <span className="flex items-center gap-1.5">
                  <MapPin aria-hidden className="h-4 w-4" />
                  {profile.city}
                </span>
              ) : null}
              <span className="flex items-center gap-1.5">
                <CalendarDays aria-hidden className="h-4 w-4" />
                Joined {formatDateTime(profile.created_at).split(",")[0]}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            {isSelf ? (
              <div className="flex flex-col items-end gap-2">
                <Link href="/settings" className="btn btn-ghost">
                  <Pencil aria-hidden className="h-4 w-4" />
                  Edit profile
                </Link>
                <div className="hidden flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm max-[768px]:flex">
                  <Link
                    href="/notifications"
                    className="text-ink-soft transition-colors hover:text-ink"
                  >
                    Notifications
                  </Link>
                  {profile.role === "moderator" || profile.role === "admin" ? (
                    <Link
                      href="/moderation"
                      className="text-ink-soft transition-colors hover:text-ink"
                    >
                      Moderation
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <FollowButton
                  targetId={profile.id}
                  initialFollowing={isFollowing}
                  signedIn={viewerId !== null}
                />
                <MessageButton
                  targetId={profile.id}
                  signedIn={viewerId !== null}
                />
              </div>
            )}
          </div>
        </div>

        {profile.bio ? (
          <p className="mt-4 text-ink-soft">{profile.bio}</p>
        ) : null}

        <dl className="mt-5 flex gap-6 border-t border-line pt-4">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt className="eyebrow">{stat.label}</dt>
              <dd className="mono mt-0.5 text-lg text-ink">
                {compactCount(stat.value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <h2 className="eyebrow mb-4 mt-8">Notices</h2>
      <PosterGrid
        key={profile.id}
        tab="latest"
        creatorId={profile.id}
        wide
        initialItems={page.items}
        initialCursor={page.nextCursor}
        manage={isSelf}
        emptyMessage={
          isSelf
            ? "You have not pasted anything up yet. Create your first notice."
            : "This person has not pasted anything up yet."
        }
      />
    </main>
  );
}
