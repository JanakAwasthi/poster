"use server";

import { getViewer, isUuid } from "@/lib/auth";
import {
  FEED_PAGE_SIZE,
  type FeedItem,
  type FeedPage,
  type FeedQuery,
} from "@/lib/feed";
import type { ServerSupabase } from "@/lib/supabase/server";

/**
 * Feed Server Functions.
 *
 * Called two ways: directly from Server Components (first page, during
 * render) and over POST from the infinite-scroll client. Because a Server
 * Function can be POSTed to directly, `getViewer()` runs its own auth check
 * — nothing here trusts the caller.
 *
 * Pagination is keyset (`created_at, id <= cursor`), never OFFSET: offsets
 * skip and repeat rows while the wall is being pasted over.
 */

const COLUMNS = `
  id, creator_id, category_id, title, description,
  image_path, image_width, image_height, image_paths,
  location_label, city, municipality, area,
  status, expires_at, created_at,
  like_count, comment_count, save_count, view_count,
  creator:profiles!posters_creator_id_fkey(
    id, username, full_name, avatar_url, is_verified
  ),
  category:categories!posters_category_id_fkey(
    id, slug, name, icon, color
  )
`.replace(/\s+/g, " ");

/** Flat variant for the public creator wall: embeds into `profiles` fail
 *  for signed-out viewers (no anon grant there), so creator/category are
 *  joined afterwards by `attachMeta`, which tolerates a failed read. */
const FLAT_COLUMNS = `
  id, creator_id, category_id, title, description,
  image_path, image_width, image_height, image_paths,
  location_label, city, municipality, area,
  status, expires_at, created_at,
  like_count, comment_count, save_count, view_count
`.replace(/\s+/g, " ");

/** Trending looks back this far; newer posts compete on velocity only. */
const TRENDING_WINDOW_MS = 48 * 60 * 60 * 1000;
/** Hard ceiling on candidates ranked in memory per trending request. */
const CANDIDATE_LIMIT = 100;
/** For-you ranks a wider recent window: followed + local posts must surface
 *  even when they are not among the very latest arrivals. */
const FORYOU_CANDIDATE_LIMIT = 200;
/** Nearby search radius for the device-fix tab. */
const NEARBY_RADIUS_M = 25_000;

type PageResult = {
  rows: unknown[];
  nextCursor: string | null;
  seed?: string | null;
};
type Cursor = { createdAt: string; id: string };

/**
 * Rows from a custom select string. postgrest-js cannot parse the timestamp
 * columns of a non-literal select, so it types them as GenericStringError —
 * at runtime they are plain ISO strings. This only re-asserts that fact.
 */
type RawRow = { id: string; created_at: string } & Record<string, unknown>;

function encodeCursor(row: { created_at: string; id: string }): string {
  return `${row.created_at}|${row.id}`;
}

function decodeCursor(cursor: string | null | undefined): Cursor | null {
  if (!cursor) return null;
  const splitAt = cursor.lastIndexOf("|");
  if (splitAt <= 0) return null;
  const createdAt = cursor.slice(0, splitAt);
  const id = cursor.slice(splitAt + 1);
  return isUuid(id) && createdAt ? { createdAt, id } : null;
}

function decodeOffset(cursor: string | null | undefined): number {
  if (!cursor?.startsWith("off:")) return 0;
  const value = Number.parseInt(cursor.slice(4), 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** For-you shuffle seed riding in the offset cursor (`off:<n>:<seed>`), so
 *  one browsing session ranks consistently while every fresh load (no
 *  cursor) reshuffles. `decodeOffset` already stops parsing at the colon. */
function decodeSeed(cursor: string | null | undefined): string | null {
  if (!cursor?.startsWith("off:")) return null;
  return cursor.split(":")[2] ?? null;
}

/** Stable 0..1 hash of a string (FNV-1a) — the shuffle jitter source. */
function hash01(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Trimmed search text, or null when the query is empty. */
function normalizedQ(q: string | undefined): string | null {
  const trimmed = q?.trim();
  return trimmed ? trimmed.slice(0, 80) : null;
}

/**
 * Resolves a category slug to its id. An unknown slug is a failed match, not
 * "no filter" — the wall must not silently widen when a stale link names a
 * category that no longer exists.
 */
async function resolveCategoryId(
  supabase: ServerSupabase,
  cat: string | undefined,
): Promise<{ matched: boolean; id: string | null }> {
  const slug = cat?.trim();
  if (!slug) return { matched: true, id: null };
  const { data, error } = await supabase
    .from("categories")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return { matched: data !== null, id: data?.id ?? null };
}

/**
 * In-memory text match for rows that arrive from an RPC (they bypass the
 * `search_posters` SQL). Mirrors its columns: title, body, place, tags.
 */
function matchesQuery(row: RawRow, q: string): boolean {
  const needle = q.toLowerCase();
  const parts: string[] = [];
  for (const key of [
    "title",
    "description",
    "city",
    "municipality",
    "area",
    "location_label",
    "custom_category",
  ]) {
    const value = row[key];
    if (typeof value === "string") parts.push(value);
  }
  if (Array.isArray(row.tags)) {
    parts.push(...row.tags.filter((tag): tag is string => typeof tag === "string"));
  }
  return parts.join(" ").toLowerCase().includes(needle);
}

function activePublic(supabase: ServerSupabase) {
  return supabase
    .from("posters")
    .select(COLUMNS)
    .eq("status", "active")
    .eq("visibility", "public");
}

async function selectPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  userId: string | null,
  profileCity: string | null,
  profileMunicipality: string | null,
): Promise<PageResult> {
  const q = normalizedQ(query.q);
  const category = await resolveCategoryId(supabase, query.cat);
  if (!category.matched) return { rows: [], nextCursor: null };

  switch (query.tab) {
    case "trending":
      return trendingPage(supabase, query, q, category.id);
    case "nearby":
      return nearbyPage(supabase, query, q, category.id);
    case "foryou":
      return forYouPage(
        supabase,
        query,
        userId,
        profileCity,
        profileMunicipality,
        q,
        category.id,
      );
    case "saved":
      return savedPage(supabase, query, userId);
    case "liked":
      return likedPage(supabase, query, userId);
    case "latest":
    default:
      return latestPage(supabase, query, q, category.id);
  }
}

/**
 * The viewer's own shelf, newest save first. Keyset runs on the
 * `saved_posters.created_at` (when it was saved), not the poster's — the
 * cursor carries the save time so re-saving an item cannot loop the page.
 * Embedded poster rows come back null when RLS hides them; those are dropped.
 */
async function savedPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  userId: string | null,
): Promise<PageResult> {
  if (!userId) return { rows: [], nextCursor: null };

  const cursor = decodeCursor(query.cursor);
  let builder = supabase
    .from("saved_posters")
    .select(
      `poster_id, saved_at:created_at, poster:posters!saved_posters_poster_id_fkey(${COLUMNS})`.replace(
        /\s+/g,
        " ",
      ),
    )
    .eq("user_id", userId);
  if (cursor) {
    builder = builder.lte("created_at", cursor.createdAt).neq("poster_id", cursor.id);
  }

  const { data, error } = await builder
    .order("created_at", { ascending: false })
    .order("poster_id", { ascending: false })
    .limit(FEED_PAGE_SIZE + 1);
  if (error) throw error;

  type SavedRow = RawRow & { saved_at: string; poster: RawRow | null };
  const rows = ((data ?? []) as unknown as SavedRow[])
    .filter((row) => row.poster !== null)
    .map((row) => ({ ...row.poster, saved_at: row.saved_at }) as SavedRow);

  return paginate(rows, (row) => `${row.saved_at}|${row.id}`, 0);
}

/**
 * The notices the viewer has liked, newest like first. Same shape as
 * `savedPage` but sourced from `poster_likes` — the keyset rides the like's
 * `created_at` (when they liked it), not the poster's, and hidden/removed
 * embedded posters drop out when RLS nulls them.
 */
async function likedPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  userId: string | null,
): Promise<PageResult> {
  if (!userId) return { rows: [], nextCursor: null };

  const cursor = decodeCursor(query.cursor);
  let builder = supabase
    .from("poster_likes")
    .select(
      `poster_id, liked_at:created_at, poster:posters!poster_likes_poster_id_fkey(${COLUMNS})`.replace(
        /\s+/g,
        " ",
      ),
    )
    .eq("user_id", userId);
  if (cursor) {
    builder = builder.lte("created_at", cursor.createdAt).neq("poster_id", cursor.id);
  }

  const { data, error } = await builder
    .order("created_at", { ascending: false })
    .order("poster_id", { ascending: false })
    .limit(FEED_PAGE_SIZE + 1);
  if (error) throw error;

  type LikedRow = RawRow & { liked_at: string; poster: RawRow | null };
  const rows = ((data ?? []) as unknown as LikedRow[])
    .filter((row) => row.poster !== null)
    .map((row) => ({ ...row.poster, liked_at: row.liked_at }) as LikedRow);

  return paginate(rows, (row) => `${row.liked_at}|${row.id}`, 0);
}

/** `created_at desc`, cut at the cursor and excluding the cursor row itself. */
async function latestPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  q: string | null,
  categoryId: string | null,
): Promise<PageResult> {
  // Search goes through the `search_posters` RPC (it matches title, body,
  // place, tags, category and creator names — things an `.ilike` chain
  // cannot reach). Its rows are newest-first but capped at 50, so paging
  // uses the offset cursor, same as trending.
  if (q) {
    const { data, error } = await supabase.rpc("search_posters", {
      p_query: q,
      p_limit: 50,
    });
    if (error) throw error;
    const rows = ((data ?? []) as unknown as RawRow[]).filter(
      (row) => !categoryId || row.category_id === categoryId,
    );
    return paginate(rows, (_row, index) => `off:${index + 1}`, decodeOffset(query.cursor));
  }

  const cursor = decodeCursor(query.cursor);

  // `lte` + `neq` (rather than a composite `or`) keeps every row that shares
  // the cursor's timestamp, then drops only the row we already handed over.
  // Filters must run before `order`/`limit`: those return a transform
  // builder, which can no longer be filtered.
  let builder = activePublic(supabase);
  if (categoryId) builder = builder.eq("category_id", categoryId);
  if (cursor) {
    builder = builder.lte("created_at", cursor.createdAt).neq("id", cursor.id);
  }

  const { data, error } = await builder
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(FEED_PAGE_SIZE + 1);
  if (error) throw error;

  return paginate((data ?? []) as unknown as RawRow[], (row) =>
    encodeCursor(row),
  );
}

/**
 * Followed creators first, then your set location — blended, not filtered:
 * a recent candidate window is scored in memory (followed + your city /
 * municipality, own posts, capped engagement, freshness) and paged with
 * offset cursors inside that window, like trending. Everything else still
 * reaches the wall below the personalised tier, so a quiet following list
 * leaves a full board instead of an empty one.
 */
async function forYouPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  userId: string | null,
  profileCity: string | null,
  profileMunicipality: string | null,
  q: string | null,
  categoryId: string | null,
): Promise<PageResult> {
  // Text search outranks personalisation: with a query, "For you" behaves
  // like the search-backed latest wall rather than silently dropping it.
  if (q) return latestPage(supabase, query, q, categoryId);
  if (!userId) return latestPage(supabase, query, q, categoryId);

  const { data: follows } = await supabase
    .from("follows")
    .select("followee_id")
    .eq("follower_id", userId)
    .limit(500);
  const followed = new Set((follows ?? []).map((row) => row.followee_id));

  let builder = activePublic(supabase);
  if (categoryId) builder = builder.eq("category_id", categoryId);
  const { data, error } = await builder
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(FORYOU_CANDIDATE_LIMIT);
  if (error) throw error;

  // One seed per browsing session (fresh load = no cursor = new seed), so
  // the wall reshuffles between refreshes but paging stays coherent.
  const seed =
    decodeSeed(query.cursor) ?? Math.random().toString(36).slice(2, 10);

  const ranked = ((data ?? []) as unknown as RawRow[])
    .map((row) => ({
      row,
      score: forYouScore(row, {
        userId,
        followed,
        city: profileCity,
        municipality: profileMunicipality,
        seed,
      }),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.row.created_at.localeCompare(a.row.created_at) ||
        b.row.id.localeCompare(a.row.id),
    )
    .map(({ row }) => row);

  const offset = decodeOffset(query.cursor);
  return {
    ...paginate(ranked, (_row, index) => `off:${index + 1}:${seed}`, offset),
    seed,
  };
}

function forYouScore(
  row: RawRow,
  ctx: {
    userId: string;
    followed: Set<string>;
    city: string | null;
    municipality: string | null;
    seed: string;
  },
): number {
  let score = 0;
  const creatorId = typeof row.creator_id === "string" ? row.creator_id : "";
  if (creatorId && ctx.followed.has(creatorId)) score += 50;
  if (creatorId && creatorId === ctx.userId) score += 12;

  const matches = (value: unknown, wanted: string | null): boolean =>
    wanted !== null &&
    typeof value === "string" &&
    value.toLowerCase() === wanted.toLowerCase();
  if (matches(row.city, ctx.city)) score += 25;
  if (matches(row.municipality, ctx.municipality)) score += 8;

  // Engagement counts, but capped so one viral post cannot pin the wall.
  score += Math.min(trendingScore(row), 15);

  // Freshness: a new post carries up to +10, decaying to 0 over ~5 days.
  const posted = Date.parse(row.created_at);
  const hours = Number.isNaN(posted)
    ? 999
    : Math.max(0, (Date.now() - posted) / 3_600_000);
  score += Math.max(0, 10 - hours / 12);

  // Per-refresh shuffle (seeded by the session seed): up to +18, sized to
  // reorder within a tier (followed 50 / city 25) without crossing tiers,
  // so every refresh shows a different wall with the same priorities.
  score += hash01(`${ctx.seed}:${row.id}`) * 18;

  return score;
}

/**
 * Engagement divided by hours since posting, over the last 48h. Ranked in
 * memory from a bounded candidate window: the score is not a column, so it
 * cannot be ordered by PostgREST, and paging stays inside that window.
 */
async function trendingPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  q: string | null,
  categoryId: string | null,
): Promise<PageResult> {
  const since = new Date(Date.now() - TRENDING_WINDOW_MS).toISOString();

  let candidates: RawRow[];
  if (q) {
    const { data, error } = await supabase.rpc("search_posters", {
      p_query: q,
      p_limit: 50,
    });
    if (error) throw error;
    const sinceMs = Date.parse(since);
    candidates = ((data ?? []) as unknown as RawRow[]).filter(
      (row) =>
        Date.parse(row.created_at) >= sinceMs &&
        (!categoryId || row.category_id === categoryId),
    );
  } else {
    let builder = activePublic(supabase);
    if (categoryId) builder = builder.eq("category_id", categoryId);
    const { data, error } = await builder
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(CANDIDATE_LIMIT);
    if (error) throw error;
    candidates = (data ?? []) as unknown as RawRow[];
  }

  const ranked = candidates
    .map((row) => ({ row, score: trendingScore(row) }))
    .sort((a, b) => b.score - a.score)
    .map(({ row }) => row);

  const offset = decodeOffset(query.cursor);
  return paginate(ranked, (_row, index) => `off:${index + 1}`, offset);
}

function trendingScore(row: RawRow): number {
  const num = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) ? value : 0;

  const posted = Date.parse(row.created_at);
  const hours = Number.isNaN(posted)
    ? 1
    : Math.max(1, (Date.now() - posted) / 3_600_000);
  const engagement =
    num(row.like_count) * 3 +
    num(row.comment_count) * 5 +
    num(row.save_count) * 4 +
    num(row.view_count) * 0.1;
  return engagement / hours;
}

/** Distance-ordered rows from the `nearby_posters` RPC (it has no joins). */
async function nearbyPage(
  supabase: ServerSupabase,
  query: FeedQuery,
  q: string | null,
  categoryId: string | null,
): Promise<PageResult> {
  const { lat, lng } = query;
  if (typeof lat !== "number" || typeof lng !== "number") {
    return { rows: [], nextCursor: null };
  }

  const { data, error } = await supabase.rpc("nearby_posters", {
    p_lat: lat,
    p_lng: lng,
    p_radius_m: NEARBY_RADIUS_M,
    p_limit: CANDIDATE_LIMIT,
  });
  if (error) throw error;

  // The RPC returns full poster rows, so category and text filters apply in
  // memory — distance order is preserved (≤100 rows, one bounded pass).
  const rows = ((data ?? []) as unknown as RawRow[]).filter(
    (row) =>
      (!categoryId || row.category_id === categoryId) &&
      (!q || matchesQuery(row, q)),
  );

  const offset = decodeOffset(query.cursor);
  return paginate(rows, (_row, index) => `off:${index + 1}`, offset);
}

/**
 * Splits a candidate list at `offset`, hands back one page, and returns the
 * cursor for the page after it. `cursorOf` receives the index in the full
 * list so offset cursors keep counting across requests.
 */
function paginate<T extends { id: string; created_at: string }>(
  rows: T[],
  cursorOf: (row: T, index: number) => string,
  offset = 0,
): PageResult {
  const window = offset > 0 ? rows.slice(offset) : rows;
  const page = window.slice(0, FEED_PAGE_SIZE);
  const last = page.at(-1);
  return {
    rows: page,
    nextCursor:
      window.length > FEED_PAGE_SIZE && last
        ? cursorOf(last, offset + page.length - 1)
        : null,
  };
}

/** Joins are eager for `latest`/`foryou`; RPC rows need a manual fetch. */
async function attachMeta(
  supabase: ServerSupabase,
  items: FeedItem[],
): Promise<void> {
  type Creator = NonNullable<FeedItem["creator"]>;
  type Category = NonNullable<FeedItem["category"]>;

  const creatorIds = [
    ...new Set(items.filter((item) => !item.creator).map((item) => item.creator_id)),
  ];
  const categoryIds = [
    ...new Set(items.filter((item) => !item.category).map((item) => item.category_id)),
  ];

  const creators: Creator[] = [];
  if (creatorIds.length > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id, username, full_name, avatar_url, is_verified")
      .in("id", creatorIds);
    creators.push(...(data ?? []));
  }

  const categories: Category[] = [];
  if (categoryIds.length > 0) {
    const { data } = await supabase
      .from("categories")
      .select("id, slug, name, icon, color")
      .in("id", categoryIds);
    categories.push(...(data ?? []));
  }

  const creatorById = new Map<string, Creator>(
    creators.map((row) => [row.id, row]),
  );
  const categoryById = new Map<string, Category>(
    categories.map((row) => [row.id, row]),
  );

  for (const item of items) {
    if (!item.creator) item.creator = creatorById.get(item.creator_id) ?? null;
    if (!item.category) {
      item.category = categoryById.get(item.category_id) ?? null;
    }
  }
}

/** Marks what this viewer has already liked or saved. */
async function attachViewerState(
  supabase: ServerSupabase,
  userId: string | null,
  items: FeedItem[],
): Promise<void> {
  if (!userId || items.length === 0) return;
  const ids = items.map((item) => item.id);
  const creatorIds = [...new Set(items.map((item) => item.creator_id))];

  const [likes, saves, follows] = await Promise.all([
    supabase
      .from("poster_likes")
      .select("poster_id")
      .eq("user_id", userId)
      .in("poster_id", ids),
    supabase
      .from("saved_posters")
      .select("poster_id")
      .eq("user_id", userId)
      .in("poster_id", ids),
    supabase
      .from("follows")
      .select("followee_id")
      .eq("follower_id", userId)
      .in("followee_id", creatorIds),
  ]);

  const liked = new Set((likes.data ?? []).map((row) => row.poster_id));
  const saved = new Set((saves.data ?? []).map((row) => row.poster_id));
  const following = new Set(
    (follows.data ?? []).map((row) => row.followee_id),
  );
  for (const item of items) {
    item.liked = liked.has(item.id);
    item.saved = saved.has(item.id);
    item.is_following = following.has(item.creator_id);
  }
}

export async function loadFeedPage(query: FeedQuery): Promise<FeedPage> {
  const viewer = await getViewer();

  const { rows, nextCursor, seed } = await selectPage(
    viewer.supabase,
    query,
    viewer.userId,
    viewer.profile?.city ?? null,
    viewer.profile?.municipality ?? null,
  );

  const items = rows.map((row) => ({
    ...(row as FeedItem),
    liked: false,
    saved: false,
    is_following: false,
  }));

  await attachMeta(viewer.supabase, items);
  await attachViewerState(viewer.supabase, viewer.userId, items);

  return { items, nextCursor, seed: seed ?? null };
}

/**
 * One creator's wall (profile page). Visibility is left entirely to RLS:
 * `posters_select` already narrows to active+public posts for everyone
 * except the owner and staff, so the profile owner sees their own drafts
 * here while visitors see only what the feed would show them.
 */
export async function loadCreatorFeedPage(
  creatorId: string,
  cursor?: string | null,
): Promise<FeedPage> {
  if (!isUuid(creatorId)) return { items: [], nextCursor: null };
  const viewer = await getViewer();

  const after = decodeCursor(cursor);
  let builder = viewer.supabase
    .from("posters")
    .select(FLAT_COLUMNS)
    .eq("creator_id", creatorId);
  if (after) {
    builder = builder.lte("created_at", after.createdAt).neq("id", after.id);
  }

  const { data, error } = await builder
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(FEED_PAGE_SIZE + 1);
  if (error) throw error;

  const { rows, nextCursor } = paginate(
    (data ?? []) as unknown as RawRow[],
    (row) => encodeCursor(row),
  );
  const items = rows.map((row) => ({
    ...(row as FeedItem),
    liked: false,
    saved: false,
    is_following: false,
  }));

  await attachMeta(viewer.supabase, items);
  await attachViewerState(viewer.supabase, viewer.userId, items);

  return { items, nextCursor };
}
