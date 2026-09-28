-- ============================================================================
-- Poster — 0002_posters.sql
-- posters, exact locations, likes, saves, views, interactions, follows
-- ============================================================================

-- ---------------------------------------------------------------------------
-- posters
-- ---------------------------------------------------------------------------
create table if not exists public.posters (
  id               uuid primary key default gen_random_uuid(),
  creator_id       uuid not null references public.profiles(id) on delete restrict,
  title            text not null check (char_length(title) between 5 and 120),
  description      text not null default '' check (char_length(description) <= 4000),
  category_id      uuid not null references public.categories(id) on delete restrict,
  custom_category  text check (char_length(custom_category) <= 60),
  tags             text[] not null default '{}',
  image_path       text,
  image_width      integer,
  image_height     integer,

  -- public (already redacted) coordinates
  lat              double precision,
  lng              double precision,
  location_label   text check (char_length(location_label) <= 200),
  location_privacy location_privacy not null default 'exact',
  city             text,
  municipality     text,
  area             text,

  contact_phone    text,
  contact_whatsapp text,
  contact_url      text,

  visibility       poster_visibility not null default 'public',
  status           poster_status not null default 'active',
  expires_at       timestamptz,
  published_at     timestamptz,

  view_count       integer not null default 0,
  like_count       integer not null default 0,
  comment_count    integer not null default 0,
  save_count       integer not null default 0,
  share_count      integer not null default 0,
  call_count       integer not null default 0,
  whatsapp_count   integer not null default 0,
  message_count    integer not null default 0,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint tags_max check (array_length(tags, 1) is null or array_length(tags, 1) <= 8),
  constraint poster_has_location check (lat is null or (lat between -90 and 90)),
  constraint poster_has_lng check (lng is null or (lng between -180 and 180))
);

create index if not exists idx_posters_feed        on public.posters (status, created_at desc);
create index if not exists idx_posters_category    on public.posters (category_id, status, created_at desc);
create index if not exists idx_posters_city        on public.posters (city, status, created_at desc);
create index if not exists idx_posters_creator     on public.posters (creator_id, status, created_at desc);
create index if not exists idx_posters_expiry      on public.posters (expires_at) where status = 'active';
create index if not exists idx_posters_tags        on public.posters using gin (tags);
create index if not exists idx_posters_geo         on public.posters using gist (public.ll_to_earth(coalesce(lat,0), coalesce(lng,0)));
create index if not exists idx_posters_title_trgm  on public.posters using gin (title gin_trgm_ops);
create index if not exists idx_posters_desc_trgm   on public.posters using gin (description gin_trgm_ops);
create index if not exists idx_posters_trending    on public.posters (status, created_at desc, like_count desc, comment_count desc);

drop trigger if exists trg_posters_touch on public.posters;
create trigger trg_posters_touch before update on public.posters
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- poster_locations — TRUE coordinates, owner/staff only
-- ---------------------------------------------------------------------------
create table if not exists public.poster_locations (
  poster_id  uuid primary key references public.posters(id) on delete cascade deferrable initially deferred,
  exact_lat  double precision not null check (exact_lat between -90 and 90),
  exact_lng  double precision not null check (exact_lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_poster_locations_touch on public.poster_locations;
create trigger trg_poster_locations_touch before update on public.poster_locations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- poster_likes (PK prevents duplicate likes)
-- ---------------------------------------------------------------------------
create table if not exists public.poster_likes (
  poster_id  uuid not null references public.posters(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poster_id, user_id)
);
create index if not exists idx_poster_likes_user on public.poster_likes (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- saved_posters
-- ---------------------------------------------------------------------------
create table if not exists public.saved_posters (
  poster_id  uuid not null references public.posters(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poster_id, user_id)
);
create index if not exists idx_saved_user on public.saved_posters (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- poster_views (deduped per viewer per day)
-- ---------------------------------------------------------------------------
create table if not exists public.poster_views (
  id          uuid primary key default gen_random_uuid(),
  poster_id   uuid not null references public.posters(id) on delete cascade,
  viewer_id   uuid references public.profiles(id) on delete set null,
  viewer_hash text not null,
  day         date not null default current_date,
  created_at  timestamptz not null default now(),
  unique (poster_id, viewer_hash, day)
);
create index if not exists idx_poster_views_poster on public.poster_views (poster_id, created_at desc);

-- ---------------------------------------------------------------------------
-- poster_interactions — the single source of truth for creator analytics
-- ---------------------------------------------------------------------------
create table if not exists public.poster_interactions (
  id         uuid primary key default gen_random_uuid(),
  poster_id  uuid not null references public.posters(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  kind       interaction_kind not null,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_poster_interactions on public.poster_interactions (poster_id, kind, created_at desc);
create index if not exists idx_poster_interactions_time on public.poster_interactions (created_at desc);

-- ---------------------------------------------------------------------------
-- follows
-- ---------------------------------------------------------------------------
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint no_self_follow check (follower_id <> followee_id)
);
create index if not exists idx_follows_followee on public.follows (followee_id);
