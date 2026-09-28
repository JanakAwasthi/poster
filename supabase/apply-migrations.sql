-- ============================================================================
-- 0001_core.sql
-- ============================================================================

-- ============================================================================
-- Poster — 0001_core.sql
-- Extensions, enums, identity, poster-mode, categories
-- ============================================================================

-- Explicit `with schema public` so every function we call below is
-- schema-qualifiable (our functions all use `set search_path = ''`).
-- cube must be installed before earthdistance.
create extension if not exists "pgcrypto"    with schema public;
create extension if not exists "citext"      with schema public;
create extension if not exists "pg_trgm"     with schema public;
create extension if not exists "cube"        with schema public;
create extension if not exists "earthdistance" with schema public;
create extension if not exists "pg_cron";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type user_role as enum ('user','moderator','admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type application_status as enum ('pending','approved','rejected','suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type location_privacy as enum ('exact','approximate','area');
exception when duplicate_object then null; end $$;

do $$ begin
  create type poster_status as enum ('draft','active','hidden','removed','archived','expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type poster_visibility as enum ('public','unlisted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_status as enum ('open','reviewing','actioned','dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_target as enum ('poster','comment','user');
exception when duplicate_object then null; end $$;

do $$ begin
  create type report_reason as enum (
    'scam','fraud','fake_information','spam','harassment','illegal_activity',
    'misleading','duplicate','inappropriate','wrong_category','other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type interaction_kind as enum (
    'view','like','unlike','save','unsave','comment','share',
    'call','whatsapp','message','map_open','contact_reveal');
exception when duplicate_object then null; end $$;

do $$ begin
  create type notification_type as enum (
    'like','comment','reply','save','follow','message',
    'poster_approved','poster_rejected','poster_suspended',
    'moderation_hidden','moderation_restored','moderation_removed',
    'expiring_soon','expired','badge_awarded','report_resolved','application_update');
exception when duplicate_object then null; end $$;

do $$ begin
  create type message_kind as enum ('text','system');
exception when duplicate_object then null; end $$;

do $$ begin
  create type message_policy as enum ('everyone','following','nobody');
exception when duplicate_object then null; end $$;

do $$ begin
  create type theme_pref as enum ('light','dark','system');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  username       citext unique,
  full_name      text check (char_length(full_name) between 0 and 80),
  avatar_url     text,
  bio            text check (char_length(bio) <= 300),
  city           text,
  municipality   text,
  area           text,
  role           user_role not null default 'user',
  is_verified    boolean not null default false,
  post_count     integer not null default 0,
  follower_count integer not null default 0,
  following_count integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint username_format check (username is null or username ~ '^[a-z0-9_]{3,30}$')
);

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- user_preferences
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id           uuid primary key references public.profiles(id) on delete cascade,
  theme             theme_pref not null default 'system',
  city              text,
  municipality      text,
  area              text,
  notification_prefs jsonb not null default '{}'::jsonb,
  feed_prefs        jsonb not null default '{}'::jsonb,
  show_phone        boolean not null default true,
  allow_messages_from message_policy not null default 'everyone',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
drop trigger if exists trg_user_preferences_touch on public.user_preferences;
create trigger trg_user_preferences_touch before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- user_blocks
-- ---------------------------------------------------------------------------
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);
create index if not exists idx_user_blocks_blocked on public.user_blocks (blocked_id);

-- ---------------------------------------------------------------------------
-- recent_searches
-- ---------------------------------------------------------------------------
create table if not exists public.recent_searches (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  query      text not null check (char_length(query) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (user_id, query)
);

-- ---------------------------------------------------------------------------
-- user_badges (system-controlled only)
-- ---------------------------------------------------------------------------
create table if not exists public.user_badges (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  badge_key  text not null check (badge_key in (
    'first_poster','community_helper','eco_hero','trusted_poster',
    'popular_poster','local_contributor','active_contributor')),
  awarded_at timestamptz not null default now(),
  reason     text,
  unique (user_id, badge_key)
);
create index if not exists idx_user_badges_user on public.user_badges (user_id);

-- ---------------------------------------------------------------------------
-- poster_applications
-- ---------------------------------------------------------------------------
create table if not exists public.poster_applications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  full_name     text not null check (char_length(full_name) between 2 and 80),
  phone         text not null check (char_length(phone) between 7 and 20),
  photo_path    text,
  city          text not null,
  municipality  text not null,
  organization  text check (char_length(organization) <= 120),
  occupation    text check (char_length(occupation) <= 120),
  reason        text not null check (char_length(reason) between 20 and 1500),
  public_info   text check (char_length(public_info) <= 600),
  status        application_status not null default 'pending',
  review_note   text,
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint one_open_application_per_user
    check (status <> 'pending' or true)
);
create index if not exists idx_applications_status on public.poster_applications (status, created_at desc);
create index if not exists idx_applications_user on public.poster_applications (user_id, created_at desc);
-- Only one pending application at a time
create unique index if not exists uq_applications_one_pending
  on public.poster_applications (user_id) where status = 'pending';

drop trigger if exists trg_applications_touch on public.poster_applications;
create trigger trg_applications_touch before update on public.poster_applications
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- poster_profiles (public contributor profile, exists only when approved)
-- ---------------------------------------------------------------------------
create table if not exists public.poster_profiles (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  photo_path   text,
  city         text,
  municipality text,
  organization text,
  occupation   text,
  verified     boolean not null default false,
  trust_score  numeric(6,2) not null default 0,
  poster_count integer not null default 0,
  joined_at    timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
drop trigger if exists trg_poster_profiles_touch on public.poster_profiles;
create trigger trg_poster_profiles_touch before update on public.poster_profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null unique check (char_length(name) between 2 and 40),
  name_ne    text,
  icon       text not null default 'tag',
  color      text not null default '#0f766e',
  sort_order integer not null default 100,
  is_system  boolean not null default true,
  owner_id   uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists idx_categories_sort on public.categories (sort_order, name);

insert into public.categories (slug, name, name_ne, icon, color, sort_order) values
  ('jobs','Jobs','रोजगारी','briefcase','#2563eb',1),
  ('rooms-flats','Rooms & Flats','कोठा र फ्ल्याट','home','#0891b2',2),
  ('property','Property','सम्पत्ति','building','#7c3aed',3),
  ('education','Education','शिक्षा','graduation-cap','#059669',4),
  ('tuition','Tuition','ट्युसन','book-open','#d97706',5),
  ('events','Events','कार्यक्रम','calendar-days','#db2777',6),
  ('business','Business','व्यापार','store','#4f46e5',7),
  ('services','Services','सेवा','wrench','#0d9488',8),
  ('buy-sell','Buy & Sell','किन्ने बेच्ने','shopping-bag','#ea580c',9),
  ('lost-found','Lost & Found','हराएको भेट्यो','search','#dc2626',10),
  ('community','Community','समुदाय','users','#16a34a',11),
  ('announcements','Announcements','घोषणा','megaphone','#9333ea',12),
  ('emergency','Emergency','आपतकाल','siren','#ef4444',13),
  ('offers','Offers','छुट','badge-percent','#f59e0b',14),
  ('vehicles','Vehicles','सवारी','car','#0284c7',15),
  ('food','Food','खाना','utensils','#e11d48',16),
  ('sports','Sports','खेलकुद','trophy','#16a34a',17),
  ('technology','Technology','प्रविधि','cpu','#4338ca',19),
  ('travel','Travel','यात्रा','plane','#0ea5e9',20),
  ('opportunities','Opportunities','अवसर','rocket','#c026d3',21),
  ('government','Government/Local Notices','सरकारी सूचना','landmark','#334155',22),
  ('organizations','Organizations','संगठन','heart-handshake','#0f766e',23),
  ('other','Other','अन्य','tag','#64748b',99)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Functions used across the app
-- ---------------------------------------------------------------------------
-- Named profile_role() rather than current_role(): CURRENT_ROLE is a reserved
-- SQL keyword and cannot be used as a function name in PostgreSQL.
create or replace function public.profile_role()
returns text
language sql stable security definer set search_path = ''
as $$ select coalesce((select role::text from public.profiles where id = auth.uid()), 'anon') $$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.profile_role() in ('moderator','admin') $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.profile_role() = 'admin' $$;

create or replace function public.is_contributor(p_user_id uuid default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.poster_profiles
    where user_id = coalesce(p_user_id, auth.uid())
  )
$$;

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  )
$$;

-- Reads `current_user`, so it must NOT be security definer (a definer function
-- would always see 'postgres' and always return true). PostgREST only ever runs
-- as `anon` / `authenticated`, so this is false for every API request.
create or replace function public.is_trusted_writer()
returns boolean language sql stable as $$
  select current_user in ('postgres','service_role','supabase_admin','supabase_auth_admin')
      or public.is_staff()
$$;

-- ---------------------------------------------------------------------------
-- Auto-create profile + preferences for every auth user
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_username text;
  v_name text;
begin
  v_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(coalesce(new.email,''), '@', 1)
  );

  v_username := lower(regexp_replace(coalesce(
    new.raw_user_meta_data->>'user_name',
    new.raw_user_meta_data->>'preferred_username',
    split_part(coalesce(new.email,''), '@', 1)
  ), '[^a-z0-9_]', '', 'g'));

  if length(v_username) < 3 then
    v_username := 'user_' || substr(md5(new.id::text), 1, 12);
  end if;

  -- de-duplicate
  while exists (select 1 from public.profiles where username = v_username) loop
    v_username := v_username || floor(random()*10)::text;
  end loop;

  insert into public.profiles (id, username, full_name, avatar_url, created_at)
  values (
    new.id,
    v_username,
    left(v_name, 80),
    new.raw_user_meta_data->>'avatar_url',
    now()
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill for users created before this migration
insert into public.profiles (id, username, full_name, avatar_url)
select u.id,
       coalesce(
         nullif(lower(regexp_replace(split_part(coalesce(u.email,'u'), '@', 1), '[^a-z0-9_]', '', 'g')), ''),
         'user_' || substr(md5(u.id::text), 1, 12)
       ) || case when exists (
         select 1 from public.profiles p2 where p2.username =
           lower(regexp_replace(split_part(coalesce(u.email,'u'), '@', 1), '[^a-z0-9_]', '', 'g'))
       ) then floor(random()*10)::text else '' end,
       coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(coalesce(u.email,''), '@', 1)),
       u.raw_user_meta_data->>'avatar_url'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select id from public.profiles where not exists (select 1 from public.user_preferences up where up.user_id = profiles.id)
on conflict (user_id) do nothing;

-- ============================================================================
-- 0002_posters.sql
-- ============================================================================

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

-- ============================================================================
-- 0003_social.sql
-- ============================================================================

-- ============================================================================
-- Poster — 0003_social.sql
-- comments, comment likes, conversations, participants, messages
-- ============================================================================

-- ---------------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------------
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  poster_id   uuid not null references public.posters(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  parent_id   uuid references public.comments(id) on delete restrict,
  body        text not null check (char_length(body) between 1 and 1200),
  like_count  integer not null default 0,
  reply_count integer not null default 0,
  edited_at   timestamptz,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_comments_poster on public.comments (poster_id, created_at);
create index if not exists idx_comments_parent on public.comments (parent_id, created_at);
create index if not exists idx_comments_user   on public.comments (user_id, created_at desc);

drop trigger if exists trg_comments_touch on public.comments;
create trigger trg_comments_touch before update on public.comments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- comment_likes
-- ---------------------------------------------------------------------------
create table if not exists public.comment_likes (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- ---------------------------------------------------------------------------
-- conversations (1:1, ordered user pair => no duplicates)
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id                uuid primary key default gen_random_uuid(),
  user_a            uuid not null references public.profiles(id) on delete cascade,
  user_b            uuid not null references public.profiles(id) on delete cascade,
  subject_poster_id uuid references public.posters(id) on delete set null,
  last_message_at   timestamptz,
  created_at        timestamptz not null default now(),
  constraint conversation_pair_ordered check (user_a < user_b),
  constraint conversation_not_self check (user_a <> user_b)
);
create unique index if not exists uq_conversations_pair
  on public.conversations (
    user_a, user_b,
    coalesce(subject_poster_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
create index if not exists idx_conversations_user_a on public.conversations (user_a, last_message_at desc nulls last);
create index if not exists idx_conversations_user_b on public.conversations (user_b, last_message_at desc nulls last);

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  last_read_at    timestamptz,
  unread_count    integer not null default 0,
  joined_at       timestamptz not null default now(),
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index if not exists idx_participants_user on public.conversation_participants (user_id);
create index if not exists idx_participants_unread on public.conversation_participants (user_id) where unread_count > 0;

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 2000),
  kind            message_kind not null default 'text',
  edited_at       timestamptz,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_sender on public.messages (sender_id, created_at desc);

-- ============================================================================
-- 0004_notifications_moderation.sql
-- ============================================================================

-- ============================================================================
-- Poster — 0004_notifications_moderation.sql
-- notifications, reports (+ abuse prevention), moderation audit log
-- ============================================================================

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  type        notification_type not null,
  entity_type text,
  entity_id   uuid,
  data        jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications (user_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- reports — abuse-resistant
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id             uuid primary key default gen_random_uuid(),
  reporter_id    uuid not null references public.profiles(id) on delete cascade,
  target_type    report_target not null,
  target_id      uuid not null,
  reason         report_reason not null,
  details        text check (char_length(details) <= 1000),
  evidence_path  text,
  weight         numeric(5,2) not null default 1.0,
  status         report_status not null default 'open',
  resolution_note text,
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  -- one report per reporter per target: kills duplicate/report-spam
  unique (reporter_id, target_type, target_id),
  constraint report_not_self check (
    not (target_type = 'user' and target_id = reporter_id)
  )
);
create index if not exists idx_reports_queue on public.reports (status, created_at desc);
create index if not exists idx_reports_target on public.reports (target_type, target_id);
create index if not exists idx_reports_reporter on public.reports (reporter_id, created_at desc);

-- Report rate limiting lives in action_throttle via
-- public.check_rate_limit('report_create', 10, 3600) (see trg_report_before_insert).

-- ---------------------------------------------------------------------------
-- moderation_actions — append-only audit log
-- ---------------------------------------------------------------------------
create table if not exists public.moderation_actions (
  id           uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references public.profiles(id) on delete restrict,
  action       text not null check (char_length(action) between 2 and 60),
  target_type  text not null,
  target_id    uuid not null,
  reason       text,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists idx_moderation_target on public.moderation_actions (target_type, target_id, created_at desc);
create index if not exists idx_moderation_time on public.moderation_actions (created_at desc);

-- ---------------------------------------------------------------------------
-- action_throttle — generic per-user rate limits (comments, posts, messages)
-- ---------------------------------------------------------------------------
create table if not exists public.action_throttle (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  action      text not null,
  window_start timestamptz not null,
  count       integer not null default 0,
  primary key (user_id, action, window_start)
);

-- Returns true (and increments) if the user is under the limit for `p_action`.
create or replace function public.check_rate_limit(p_action text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  -- No signed-in user (anon, service role, SQL editor, cron) => not rate limited here.
  if auth.uid() is null then
    return true;
  end if;

  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.action_throttle (user_id, action, window_start, count)
  values (auth.uid(), p_action, v_window, 1)
  on conflict (user_id, action, window_start)
  do update set count = public.action_throttle.count + 1
  returning count into v_count;

  return v_count <= p_max;
end $$;

-- ============================================================================
-- 0005_functions_triggers.sql
-- ============================================================================

-- ============================================================================
-- Poster — 0005_functions_triggers.sql
-- Location redaction, publish guard, counters, notifications, jobs
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. LOCATION PRIVACY — redaction happens in the database
-- ---------------------------------------------------------------------------
create or replace function public.redact_coords(
  p_lat double precision,
  p_lng double precision,
  p_privacy location_privacy,
  p_seed uuid
) returns table (lat double precision, lng double precision)
language plpgsql immutable as $$
declare
  v_radians float8;
  v_bearing float8;
  v_km      float8;
  v_h       float8;
begin
  -- NOTE: this function is RETURNS TABLE, so it must emit its row with
  -- RETURN NEXT. A bare RETURN; would end the function with zero rows and
  -- every "select ... into" on the result would silently become NULL.
  if p_lat is null or p_lng is null then
    lat := p_lat; lng := p_lng;
  elsif p_privacy = 'exact' then
    lat := p_lat; lng := p_lng;
  elsif p_privacy = 'area' then
    -- snap to a ~0.01 degree grid (~1.1 km) so only the locality is exposed
    lat := round(p_lat * 100) / 100;
    lng := round(p_lng * 100) / 100;
  else
    -- approximate: deterministic pseudo-random offset of 150–450 m, stable per poster
    v_radians := (('x' || substr(md5(p_seed::text || 'bearing'), 1, 8))::bit(32)::bigint % 36000) / 100.0;
    v_km := 0.15 + ( (('x' || substr(md5(p_seed::text || 'dist'), 1, 8))::bit(32)::bigint % 300) / 1000.0 );
    v_h  := v_km / 6371.0;
    v_bearing := radians(v_radians);

    lat := degrees(asin(sin(radians(p_lat)) * cos(v_h) + cos(radians(p_lat)) * sin(v_h) * cos(v_bearing)));
    lng := p_lng + degrees(atan2(
      sin(v_bearing) * sin(v_h) * cos(radians(p_lat)),
      cos(v_h) - sin(radians(p_lat)) * sin(radians(lat))
    ));
  end if;

  return next;
end $$;

-- BEFORE INSERT/UPDATE on posters: capture exact coords, publish redacted coords
create or replace function public.trg_posters_redact_location()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_exact_lat double precision;
  v_exact_lng double precision;
  v_is_new boolean := tg_op = 'INSERT';
begin
  if new.lat is null or new.lng is null then
    return new;
  end if;

  if v_is_new then
    v_exact_lat := new.lat;
    v_exact_lng := new.lng;
    insert into public.poster_locations (poster_id, exact_lat, exact_lng)
    values (new.id, v_exact_lat, v_exact_lng)
    on conflict (poster_id) do update
      set exact_lat = excluded.exact_lat,
          exact_lng = excluded.exact_lng;
  else
    -- Only treat the incoming coordinates as a NEW exact point if they actually
    -- changed relative to what we last published (old.lat/lng are redacted).
    if new.lat is distinct from old.lat or new.lng is distinct from old.lng then
      insert into public.poster_locations (poster_id, exact_lat, exact_lng)
      values (new.id, new.lat, new.lng)
      on conflict (poster_id) do update
        set exact_lat = excluded.exact_lat,
            exact_lng = excluded.exact_lng;
    end if;
  end if;

  select pl.exact_lat, pl.exact_lng into v_exact_lat, v_exact_lng
  from public.poster_locations pl where pl.poster_id = new.id;

  if v_exact_lat is null then
    return new;
  end if;

  select rc.lat, rc.lng into new.lat, new.lng
  from public.redact_coords(v_exact_lat, v_exact_lng, new.location_privacy, new.id) rc;

  return new;
end $$;

drop trigger if exists trg_posters_location on public.posters;
create trigger trg_posters_location
  before insert or update of lat, lng, location_privacy on public.posters
  for each row execute function public.trg_posters_redact_location();

-- ---------------------------------------------------------------------------
-- 2. PUBLISH GUARD — only approved contributors may publish
-- ---------------------------------------------------------------------------
create or replace function public.trg_posters_publish_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- RLS on public.posters already enforces creator_id = auth.uid() for the
  -- anon/authenticated roles, so this only guards against spoofed creators.
  -- Trusted writers (postgres/service_role: migrations, seeds, cron) insert on
  -- behalf of users and must not be blocked — auth.uid() is null for them.
  if not public.is_trusted_writer() and new.creator_id <> auth.uid() then
    raise exception 'publish_not_allowed';
  end if;

  -- Staff (and trusted writers) may publish official notices without going
  -- through the contributor application flow.
  if new.status in ('active','draft')
     and not public.is_trusted_writer()
     and not exists (
    select 1 from public.poster_profiles pp where pp.user_id = new.creator_id
  ) then
    raise exception 'publish_not_allowed';
  end if;

  if not public.check_rate_limit('poster_create', 20, 86400) then
    raise exception 'rate_limited';
  end if;

  if new.published_at is null and new.status = 'active' then
    new.published_at := now();
  end if;

  if new.expires_at is null and new.status = 'active' then
    new.expires_at := now() + interval '30 days';
  end if;

  return new;
end $$;

drop trigger if exists trg_posters_publish_guard on public.posters;
create trigger trg_posters_publish_guard
  before insert on public.posters
  for each row execute function public.trg_posters_publish_guard();

-- ---------------------------------------------------------------------------
-- 3. COUNTERS
-- ---------------------------------------------------------------------------
create or replace function public.sync_poster_like_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.posters set like_count = like_count + 1 where id = new.poster_id;
  elsif tg_op = 'DELETE' then
    update public.posters set like_count = greatest(like_count - 1, 0) where id = old.poster_id;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_likes_count on public.poster_likes;
create trigger trg_likes_count after insert or delete on public.poster_likes
  for each row execute function public.sync_poster_like_count();

create or replace function public.sync_poster_save_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.posters set save_count = save_count + 1 where id = new.poster_id;
  elsif tg_op = 'DELETE' then
    update public.posters set save_count = greatest(save_count - 1, 0) where id = old.poster_id;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_saves_count on public.saved_posters;
create trigger trg_saves_count after insert or delete on public.saved_posters
  for each row execute function public.sync_poster_save_count();

create or replace function public.sync_comment_counts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.posters set comment_count = comment_count + 1 where id = new.poster_id;
    if new.parent_id is not null then
      update public.comments set reply_count = reply_count + 1 where id = new.parent_id;
    end if;
    update public.profiles set post_count = post_count where id = new.user_id;
  elsif tg_op = 'DELETE' then
    update public.posters set comment_count = greatest(comment_count - 1, 0) where id = old.poster_id;
    if old.parent_id is not null then
      update public.comments set reply_count = greatest(reply_count - 1, 0) where id = old.parent_id;
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_comments_count on public.comments;
create trigger trg_comments_count after insert or delete on public.comments
  for each row execute function public.sync_comment_counts();

create or replace function public.sync_comment_like_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.comments set like_count = like_count + 1 where id = new.comment_id;
  elsif tg_op = 'DELETE' then
    update public.comments set like_count = greatest(like_count - 1, 0) where id = old.comment_id;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_comment_likes_count on public.comment_likes;
create trigger trg_comment_likes_count after insert or delete on public.comment_likes
  for each row execute function public.sync_comment_like_count();

create or replace function public.sync_poster_view_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.posters set view_count = view_count + 1 where id = new.poster_id;
  return new;
end $$;

drop trigger if exists trg_views_count on public.poster_views;
create trigger trg_views_count after insert on public.poster_views
  for each row execute function public.sync_poster_view_count();

create or replace function public.sync_poster_totals()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'active' then
    update public.profiles set post_count = post_count + 1 where id = new.creator_id;
    update public.poster_profiles set poster_count = poster_count + 1 where user_id = new.creator_id;
  elsif tg_op = 'DELETE' then
    update public.profiles set post_count = greatest(post_count - 1, 0) where id = old.creator_id;
    update public.poster_profiles set poster_count = greatest(poster_count - 1, 0) where user_id = old.creator_id;
  elsif tg_op = 'UPDATE' and old.status <> 'active' and new.status = 'active' then
    update public.profiles set post_count = post_count + 1 where id = new.creator_id;
    update public.poster_profiles set poster_count = poster_count + 1 where user_id = new.creator_id;
  elsif tg_op = 'UPDATE' and old.status = 'active' and new.status <> 'active' then
    update public.profiles set post_count = greatest(post_count - 1, 0) where id = new.creator_id;
    update public.poster_profiles set poster_count = greatest(poster_count - 1, 0) where user_id = new.creator_id;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_posters_totals on public.posters;
create trigger trg_posters_totals after insert or update of status or delete on public.posters
  for each row execute function public.sync_poster_totals();

-- ---------------------------------------------------------------------------
-- 4. COMMENT nesting depth (max 2 levels)
-- ---------------------------------------------------------------------------
create or replace function public.trg_comment_reparent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_root uuid;
begin
  if new.parent_id is not null then
    select coalesce(parent_id, id) into v_root from public.comments where id = new.parent_id;
    if v_root is distinct from new.parent_id then
      new.parent_id := v_root;
    end if;
  end if;

  if not public.check_rate_limit('comment_create', 30, 600) then
    raise exception 'rate_limited';
  end if;

  return new;
end $$;

drop trigger if exists trg_comments_reparent on public.comments;
create trigger trg_comments_reparent before insert on public.comments
  for each row execute function public.trg_comment_reparent();

-- ---------------------------------------------------------------------------
-- 5. NOTIFICATIONS
-- ---------------------------------------------------------------------------
create or replace function public.notify(
  p_user_id uuid,
  p_type notification_type,
  p_actor_id uuid default null,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_data jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_prefs jsonb;
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return;
  end if;
  if public.is_blocked_between(p_user_id, p_actor_id) then
    return;
  end if;

  select coalesce(up.notification_prefs, '{}'::jsonb) into v_prefs
  from public.user_preferences up where up.user_id = p_user_id;

  if coalesce(v_prefs->>p_type::text, 'true') = 'false' then
    return;
  end if;

  insert into public.notifications (user_id, actor_id, type, entity_type, entity_id, data)
  values (p_user_id, p_actor_id, p_type, p_entity_type, p_entity_id, p_data);
end $$;

create or replace function public.trg_like_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_creator uuid;
begin
  select creator_id into v_creator from public.posters where id = new.poster_id;
  insert into public.poster_interactions (poster_id, user_id, kind)
  values (new.poster_id, new.user_id, 'like');
  perform public.notify(v_creator, 'like', new.user_id, 'poster', new.poster_id,
    jsonb_build_object('like_count', (select like_count from public.posters where id = new.poster_id)));
  return new;
end $$;

drop trigger if exists trg_likes_notify on public.poster_likes;
create trigger trg_likes_notify after insert on public.poster_likes
  for each row execute function public.trg_like_notify();

create or replace function public.trg_save_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_creator uuid;
begin
  select creator_id into v_creator from public.posters where id = new.poster_id;
  insert into public.poster_interactions (poster_id, user_id, kind)
  values (new.poster_id, new.user_id, 'save');
  perform public.notify(v_creator, 'save', new.user_id, 'poster', new.poster_id);
  return new;
end $$;

drop trigger if exists trg_saves_notify on public.saved_posters;
create trigger trg_saves_notify after insert on public.saved_posters
  for each row execute function public.trg_save_notify();

create or replace function public.trg_comment_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_creator uuid;
  v_parent_author uuid;
  v_parent_poster uuid;
begin
  select creator_id into v_creator from public.posters where id = new.poster_id;

  insert into public.poster_interactions (poster_id, user_id, kind)
  values (new.poster_id, new.user_id, 'comment');

  perform public.notify(v_creator, 'comment', new.user_id, 'comment', new.id,
    jsonb_build_object('poster_id', new.poster_id, 'excerpt', left(new.body, 120)));

  if new.parent_id is not null then
    select user_id, poster_id into v_parent_author, v_parent_poster
    from public.comments where id = new.parent_id;
    if v_parent_author is distinct from v_creator then
      perform public.notify(v_parent_author, 'reply', new.user_id, 'comment', new.id,
        jsonb_build_object('poster_id', new.poster_id, 'excerpt', left(new.body, 120)));
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_comments_notify on public.comments;
create trigger trg_comments_notify after insert on public.comments
  for each row execute function public.trg_comment_notify();

-- ---------------------------------------------------------------------------
-- 6. MESSAGES — unread counts + notifications + rate limit
-- ---------------------------------------------------------------------------
create or replace function public.trg_message_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_recipient uuid;
begin
  if not public.check_rate_limit('message_send', 60, 60) then
    raise exception 'rate_limited';
  end if;

  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;

  update public.conversation_participants
    set unread_count = unread_count + 1
  where conversation_id = new.conversation_id
    and user_id <> new.sender_id
    and muted = false;

  select cp.user_id into v_recipient
  from public.conversation_participants cp
  where cp.conversation_id = new.conversation_id and cp.user_id <> new.sender_id
  limit 1;

  perform public.notify(v_recipient, 'message', new.sender_id, 'conversation', new.conversation_id,
    jsonb_build_object('excerpt', left(new.body, 120), 'conversation_id', new.conversation_id));

  return new;
end $$;

drop trigger if exists trg_messages_after_insert on public.messages;
create trigger trg_messages_after_insert after insert on public.messages
  for each row execute function public.trg_message_after_insert();

create or replace function public.get_or_create_conversation(
  p_other uuid,
  p_poster_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;
  if p_other = v_me then
    raise exception 'cannot_message_self';
  end if;
  if public.is_blocked_between(v_me, p_other) then
    raise exception 'blocked';
  end if;
  if not exists (select 1 from public.profiles where id = p_other) then
    raise exception 'user_not_found';
  end if;

  if (select allow_messages_from from public.user_preferences where user_id = p_other) = 'nobody' then
    raise exception 'messages_disabled';
  end if;

  v_a := least(v_me, p_other);
  v_b := greatest(v_me, p_other);

  select id into v_id from public.conversations
  where user_a = v_a and user_b = v_b
    and coalesce(subject_poster_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(p_poster_id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_id is not null then
    return v_id;
  end if;

  insert into public.conversations (user_a, user_b, subject_poster_id)
  values (v_a, v_b, p_poster_id)
  returning id into v_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (v_id, v_a), (v_id, v_b)
  on conflict do nothing;

  return v_id;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.conversation_participants
    set last_read_at = now(), unread_count = 0
  where conversation_id = p_conversation and user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- 7. POSTER MODE — application review cascade
-- ---------------------------------------------------------------------------
create or replace function public.trg_application_reviewed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending' and new.status = 'approved' then
    insert into public.poster_profiles
      (user_id, display_name, photo_path, city, municipality, organization, occupation)
    values
      (new.user_id, new.full_name, new.photo_path, new.city, new.municipality,
       new.organization, new.occupation)
    on conflict (user_id) do update
      set display_name = excluded.display_name,
          photo_path   = excluded.photo_path,
          city         = excluded.city,
          municipality = excluded.municipality,
          organization = excluded.organization,
          occupation   = excluded.occupation,
          updated_at   = now();

    update public.profiles set is_verified = true where id = new.user_id and role = 'user';
    perform public.notify(new.user_id, 'poster_approved', null, 'application', new.id,
      jsonb_build_object('status', 'approved'));
    perform public.notify(new.user_id, 'application_update', null, 'application', new.id,
      jsonb_build_object('status', 'approved', 'note', new.review_note));

  elsif old.status = 'pending' and new.status = 'rejected' then
    perform public.notify(new.user_id, 'poster_rejected', null, 'application', new.id,
      jsonb_build_object('status', 'rejected', 'note', new.review_note));

  elsif new.status = 'suspended' then
    delete from public.poster_profiles where user_id = new.user_id;
    update public.profiles set is_verified = false where id = new.user_id;
    perform public.notify(new.user_id, 'poster_suspended', null, 'application', new.id,
      jsonb_build_object('status', 'suspended', 'note', new.review_note));

  elsif old.status = 'suspended' and new.status = 'approved' then
    insert into public.poster_profiles (user_id, display_name, city, municipality)
    values (new.user_id, new.full_name, new.city, new.municipality)
    on conflict (user_id) do nothing;
  end if;

  return new;
end $$;

drop trigger if exists trg_applications_reviewed on public.poster_applications;
create trigger trg_applications_reviewed after update of status on public.poster_applications
  for each row execute function public.trg_application_reviewed();

-- ---------------------------------------------------------------------------
-- 8. REPORTS — weight scoring + throttle (no "5 flags = delete")
-- ---------------------------------------------------------------------------
create or replace function public.trg_report_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_account_age_days integer;
  v_prior_open integer;
  v_prior_accepted integer;
  v_prior_dismissed integer;
  v_window_count integer;
  v_weight numeric := 1.0;
begin
  if not public.check_rate_limit('report_create', 10, 3600) then
    raise exception 'rate_limited';
  end if;

  select floor(extract(epoch from (now() - created_at)) / 86400)::integer
    into v_account_age_days from public.profiles where id = auth.uid();

  select count(*) filter (where status in ('open','reviewing')),
         count(*) filter (where status = 'actioned'),
         count(*) filter (where status = 'dismissed')
    into v_prior_open, v_prior_accepted, v_prior_dismissed
  from public.reports where reporter_id = auth.uid() and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  -- weight: account maturity + track record, never blind volume
  v_weight := 1.0;
  if coalesce(v_account_age_days, 0) < 7  then v_weight := v_weight * 0.4; end if;
  if coalesce(v_account_age_days, 0) >= 90 then v_weight := v_weight * 1.3; end if;
  if coalesce(v_prior_dismissed, 0) > coalesce(v_prior_accepted, 0) then
    v_weight := v_weight * 0.5;
  end if;
  if coalesce(v_prior_accepted, 0) >= 3 then v_weight := v_weight * 1.2; end if;
  if coalesce(v_prior_open, 0) >= 5 then v_weight := v_weight * 0.6; end if;

  new.weight := round(greatest(0.1, least(v_weight, 3.0))::numeric, 2);

  -- a target is never auto-actioned; humans review the queue
  return new;
end $$;

drop trigger if exists trg_reports_before_insert on public.reports;
create trigger trg_reports_before_insert before insert on public.reports
  for each row execute function public.trg_report_before_insert();

-- Append-only audit log
create or replace function public.block_moderation_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'moderation_actions is append_only';
end $$;

drop trigger if exists trg_moderation_no_update on public.moderation_actions;
create trigger trg_moderation_no_update before update or delete on public.moderation_actions
  for each row execute function public.block_moderation_mutation();

-- ---------------------------------------------------------------------------
-- 9. VIEW + INTERACTION RPCs
-- ---------------------------------------------------------------------------
create or replace function public.record_poster_view(p_poster uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_creator uuid;
begin
  select creator_id into v_creator from public.posters where id = p_poster and status = 'active';
  if v_creator is null then
    return false;
  end if;

  -- md5() is a pg_catalog builtin: no extension lookup under search_path = ''.
  -- This is only a dedup key, not a secret, so collision resistance is enough.
  v_hash := md5(
    coalesce(auth.uid()::text, 'anon') || '|' || p_poster::text || '|' || current_date::text
  );

  begin
    insert into public.poster_views (poster_id, viewer_id, viewer_hash, day)
    values (p_poster, auth.uid(), v_hash, current_date);
  exception when unique_violation then
    return false;
  end;

  insert into public.poster_interactions (poster_id, user_id, kind)
  values (p_poster, auth.uid(), 'view');

  return true;
end $$;

create or replace function public.record_interaction(
  p_poster uuid,
  p_kind interaction_kind,
  p_meta jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.poster_interactions (poster_id, user_id, kind, meta)
  values (p_poster, auth.uid(), p_kind, p_meta);
end $$;

-- ---------------------------------------------------------------------------
-- 10. GEO — privacy-safe proximity
-- ---------------------------------------------------------------------------
create or replace function public.nearby_posters(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 5000,
  p_limit integer default 30
) returns setof public.posters
language sql stable security definer set search_path = '' as $$
  select p.*
  from public.posters p
  where p.status = 'active'
    and p.visibility = 'public'
    and p.lat is not null
    and p.lng is not null
    and public.earth_box(public.ll_to_earth(p_lat, p_lng), p_radius_m) OPERATOR(public.@>) public.ll_to_earth(p.lat, p.lng)::public.cube
    and public.earth_distance(public.ll_to_earth(p_lat, p_lng), public.ll_to_earth(p.lat, p.lng)) <= p_radius_m
    and not public.is_blocked_between(auth.uid(), p.creator_id)
  order by public.earth_distance(public.ll_to_earth(p_lat, p_lng), public.ll_to_earth(p.lat, p.lng))
  limit least(p_limit, 100);
$$;

create or replace function public.search_posters(p_query text, p_limit integer default 30)
returns setof public.posters
language sql stable security definer set search_path = '' as $$
  select p.*
  from public.posters p
  where p.status = 'active'
    and p.visibility = 'public'
    and (
      p.title ilike '%' || p_query || '%'
      or p.description ilike '%' || p_query || '%'
      or exists (select 1 from public.categories c
                 where c.id = p.category_id and c.name ilike '%' || p_query || '%')
      or p.city ilike '%' || p_query || '%'
      or p.municipality ilike '%' || p_query || '%'
      or p.area ilike '%' || p_query || '%'
      or (p.tags && array[p_query])
      or exists (select 1 from public.profiles pr
                 where pr.id = p.creator_id
                   and (pr.username::text ilike '%' || p_query || '%'
                        or pr.full_name ilike '%' || p_query || '%'))
    )
    and not public.is_blocked_between(auth.uid(), p.creator_id)
  order by p.created_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.trending_score(p public.posters)
returns numeric language sql stable as $$
  select round((
    (p.like_count * 3 + p.comment_count * 4 + p.save_count * 3 + p.share_count * 5 + p.view_count * 0.15)
    / greatest(1, pow(extract(epoch from (now() - coalesce(p.published_at, p.created_at))) / 3600.0, 1.1))
  )::numeric, 3);
$$;

-- ---------------------------------------------------------------------------
-- 11. BADGES — system controlled only
-- ---------------------------------------------------------------------------
create or replace function public.award_badge(p_user uuid, p_key text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_badges (user_id, badge_key, reason)
  values (p_user, p_key, p_reason)
  on conflict (user_id, badge_key) do nothing;

  perform public.notify(p_user, 'badge_awarded', null, 'badge', null,
    jsonb_build_object('badge', p_key, 'reason', p_reason));
end $$;

create or replace function public.job_badges()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select user_id from public.poster_profiles loop
    if not exists (select 1 from public.user_badges where user_id = r.user_id and badge_key = 'first_poster') then
      perform public.award_badge(r.user_id, 'first_poster', 'Published a first notice');
    end if;

    if (select poster_count from public.poster_profiles where user_id = r.user_id) >= 10 then
      perform public.award_badge(r.user_id, 'active_contributor', '10+ notices published');
    end if;

    if (select count(*) from public.poster_interactions pi
        join public.posters p on p.id = pi.poster_id
        where p.creator_id = r.user_id and pi.kind = 'comment') >= 25 then
      perform public.award_badge(r.user_id, 'community_helper', 'Community answered 25+ times');
    end if;

    if (select sum(view_count) from public.posters where creator_id = r.user_id) >= 5000 then
      perform public.award_badge(r.user_id, 'popular_poster', '5,000+ views');
    end if;

    if exists (select 1 from public.poster_interactions pi
               join public.posters p on p.id = pi.poster_id
               where p.creator_id = r.user_id and pi.kind in ('call','whatsapp','message')
               limit 1)
       and (select count(*) from public.reports rp
            join public.posters p2 on p2.id = rp.target_id
            where rp.target_type = 'poster' and p2.creator_id = r.user_id) = 0 then
      perform public.award_badge(r.user_id, 'trusted_poster', 'Trusted by the community');
    end if;

    if exists (select 1 from public.posters p
               where p.creator_id = r.user_id
                 and p.category_id in (select id from public.categories where slug in ('community','announcements','government')))
       and (select count(*) from public.posters p3 where p3.creator_id = r.user_id) >= 5 then
      perform public.award_badge(r.user_id, 'local_contributor', 'Local notices published');
    end if;

    if exists (select 1 from public.posters p4
               where p4.creator_id = r.user_id
                 and p4.category_id in (select id from public.categories where slug in ('lost-found','emergency','offers'))) then
      perform public.award_badge(r.user_id, 'eco_hero', 'Helped the neighbourhood');
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 12. EXPIRATION + maintenance jobs
-- ---------------------------------------------------------------------------
create or replace function public.job_archive_expired_posters()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer := 0; r record;
begin
  for r in
    select id, creator_id, title from public.posters
    where status = 'active' and expires_at is not null and expires_at <= now()
  loop
    update public.posters set status = 'expired' where id = r.id;
    perform public.notify(r.creator_id, 'expired', null, 'poster', r.id,
      jsonb_build_object('title', r.title));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create or replace function public.job_warn_expiring_posters()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  insert into public.notifications (user_id, type, entity_type, entity_id, data)
  select p.creator_id, 'expiring_soon', 'poster', p.id,
         jsonb_build_object('title', p.title, 'expires_at', p.expires_at)
  from public.posters p
  where p.status = 'active'
    and p.expires_at between now() and now() + interval '48 hours'
    and p.expires_at > now()
    and not exists (
      select 1 from public.notifications n
      where n.user_id = p.creator_id
        and n.type = 'expiring_soon'
        and n.entity_id = p.id
        and n.created_at > now() - interval '4 days')
  limit 500;

  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
end $$;

create or replace function public.job_prune_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  delete from public.notifications
  where read_at is not null and created_at < now() - interval '90 days';
  get diagnostics v = row_count;
  return v;
end $$;

-- Schedule jobs (idempotent)
select cron.schedule('poster-archive-expired', '*/15 * * * *',
  $$select public.job_archive_expired_posters()$$);
select cron.schedule('poster-warn-expiring', '0 * * * *',
  $$select public.job_warn_expiring_posters()$$);
select cron.schedule('poster-prune-notifications', '30 3 * * *',
  $$select public.job_prune_notifications()$$);
select cron.schedule('poster-badges', '0 4 * * *',
  $$select public.job_badges()$$);

-- ============================================================================
-- 0006_rls.sql
-- ============================================================================

-- ============================================================================
-- Poster - 0006_rls.sql
-- Enable RLS on every table, add least-privilege policies, field protection
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- Reads `current_user`, so it must NOT be security definer (a definer function
-- would always see 'postgres' and always return true).
create or replace function public.is_trusted_writer()
returns boolean language sql stable as $$
  select current_user in ('postgres','service_role','supabase_admin','supabase_auth_admin')
      or public.is_staff()
$$;

-- ----------------------------------------------------------------------------
-- Enable RLS everywhere
-- ----------------------------------------------------------------------------

do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not like 'pg_%'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- RLS is enabled but NOT forced, so SECURITY DEFINER functions owned by
-- `postgres` (notifications, counters, moderation) can still write on behalf of
-- users. The `authenticated` and `anon` roles that PostgREST uses are never the
-- table owner, so they always obey these policies.

-- ----------------------------------------------------------------------------
-- profiles
-- ----------------------------------------------------------------------------

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (true);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete using (id = auth.uid());

-- NOTE: these *_protect triggers are deliberately NOT security definer, so that
-- `current_user` still identifies the real caller (authenticated / anon) and
-- is_trusted_writer() can distinguish a UI edit from server-side maintenance.

create or replace function public.trg_profiles_protect()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_trusted_writer() then
    new.role        := old.role;
    new.is_verified := old.is_verified;
    new.post_count  := old.post_count;
    new.follower_count := old.follower_count;
    new.following_count := old.following_count;
    new.created_at  := old.created_at;

    if new.username is distinct from old.username then
      if exists (select 1 from public.profiles p where p.username = new.username and p.id <> old.id) then
        raise exception 'username_taken';
      end if;
      if new.username is null or new.username !~ '^[a-z0-9_]{3,30}$' then
        raise exception 'invalid_username';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_protect on public.profiles;
create trigger trg_profiles_protect before update on public.profiles
  for each row execute function public.trg_profiles_protect();

-- ----------------------------------------------------------------------------
-- user_preferences / user_blocks / recent_searches
-- ----------------------------------------------------------------------------

drop policy if exists prefs_all on public.user_preferences;
create policy prefs_all on public.user_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists blocks_select on public.user_blocks;
create policy blocks_select on public.user_blocks
  for select using (blocker_id = auth.uid() or blocked_id = auth.uid());

drop policy if exists blocks_insert on public.user_blocks;
create policy blocks_insert on public.user_blocks
  for insert with check (blocker_id = auth.uid());

drop policy if exists blocks_delete on public.user_blocks;
create policy blocks_delete on public.user_blocks
  for delete using (blocker_id = auth.uid());

drop policy if exists recent_searches_all on public.recent_searches;
create policy recent_searches_all on public.recent_searches
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- user_badges - public read, system write only
-- ----------------------------------------------------------------------------

drop policy if exists badges_select on public.user_badges;
create policy badges_select on public.user_badges for select using (true);
-- no insert/update/delete policies => only SECURITY DEFINER code can write

-- ----------------------------------------------------------------------------
-- poster_applications
-- ----------------------------------------------------------------------------

drop policy if exists applications_select on public.poster_applications;
create policy applications_select on public.poster_applications
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists applications_insert on public.poster_applications;
create policy applications_insert on public.poster_applications
  for insert with check (
    user_id = auth.uid()
    and public.check_rate_limit('application_create', 3, 86400)
  );

drop policy if exists applications_update on public.poster_applications;
create policy applications_update on public.poster_applications
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists applications_delete on public.poster_applications;
create policy applications_delete on public.poster_applications
  for delete using (user_id = auth.uid() and status = 'pending');

-- ----------------------------------------------------------------------------
-- poster_profiles - public contributor card, system-managed
-- ----------------------------------------------------------------------------

drop policy if exists poster_profiles_select on public.poster_profiles;
create policy poster_profiles_select on public.poster_profiles for select using (true);
-- no write policies: created/updated only by the application-review trigger

-- ----------------------------------------------------------------------------
-- categories
-- ----------------------------------------------------------------------------

drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select using (true);

drop policy if exists categories_insert on public.categories;
create policy categories_insert on public.categories
  for insert with check (public.is_staff() and (owner_id = auth.uid() or owner_id is null));

drop policy if exists categories_update on public.categories;
create policy categories_update on public.categories
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists categories_delete on public.categories;
create policy categories_delete on public.categories
  for delete using (public.is_admin());

-- ----------------------------------------------------------------------------
-- posters
-- ----------------------------------------------------------------------------

drop policy if exists posters_select on public.posters;
create policy posters_select on public.posters for select using (
  (
    status = 'active'
    and visibility = 'public'
    and not public.is_blocked_between(auth.uid(), creator_id)
  )
  or creator_id = auth.uid()
  or public.is_staff()
);

-- Staff may publish official notices without a contributor profile.
drop policy if exists posters_insert on public.posters;
create policy posters_insert on public.posters
  for insert with check (
    creator_id = auth.uid()
    and (public.is_contributor(auth.uid()) or public.is_staff())
  );

drop policy if exists posters_update on public.posters;
create policy posters_update on public.posters
  for update using (creator_id = auth.uid() or public.is_staff())
  with check (creator_id = auth.uid() or public.is_staff());

drop policy if exists posters_delete on public.posters;
create policy posters_delete on public.posters
  for delete using (creator_id = auth.uid() or public.is_admin());

create or replace function public.trg_posters_protect()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_trusted_writer() then
    return new;
  end if;

  new.creator_id   := old.creator_id;
  new.created_at   := old.created_at;
  new.published_at := old.published_at;
  new.view_count      := old.view_count;
  new.like_count      := old.like_count;
  new.comment_count   := old.comment_count;
  new.save_count      := old.save_count;
  new.share_count     := old.share_count;
  new.call_count      := old.call_count;
  new.whatsapp_count  := old.whatsapp_count;
  new.message_count   := old.message_count;

  new.status := case
    when new.status in ('archived','active','draft') then new.status
    else old.status
  end;

  if new.status = 'active' and old.status <> 'active'
     and not public.is_contributor(new.creator_id) then
    raise exception 'publish_not_allowed';
  end if;

  return new;
end $$;

drop trigger if exists trg_posters_protect on public.posters;
create trigger trg_posters_protect before update on public.posters
  for each row execute function public.trg_posters_protect();

-- ----------------------------------------------------------------------------
-- poster_locations - EXACT coordinates: owner + staff only
-- ----------------------------------------------------------------------------

drop policy if exists poster_locations_select on public.poster_locations;
create policy poster_locations_select on public.poster_locations
  for select using (
    public.is_staff()
    or exists (select 1 from public.posters p where p.id = poster_id and p.creator_id = auth.uid())
  );

drop policy if exists poster_locations_insert on public.poster_locations;
create policy poster_locations_insert on public.poster_locations
  for insert with check (
    public.is_staff()
    or exists (select 1 from public.posters p where p.id = poster_id and p.creator_id = auth.uid())
  );

drop policy if exists poster_locations_update on public.poster_locations;
create policy poster_locations_update on public.poster_locations
  for update using (
    public.is_staff()
    or exists (select 1 from public.posters p where p.id = poster_id and p.creator_id = auth.uid())
  )
  with check (
    public.is_staff()
    or exists (select 1 from public.posters p where p.id = poster_id and p.creator_id = auth.uid())
  );
-- no DELETE policy: exact points are removed by cascade with their poster

-- ----------------------------------------------------------------------------
-- poster_likes / saved_posters
-- ----------------------------------------------------------------------------

drop policy if exists likes_select on public.poster_likes;
create policy likes_select on public.poster_likes for select using (user_id = auth.uid());

drop policy if exists likes_insert on public.poster_likes;
create policy likes_insert on public.poster_likes for insert with check (user_id = auth.uid());

drop policy if exists likes_delete on public.poster_likes;
create policy likes_delete on public.poster_likes for delete using (user_id = auth.uid());

drop policy if exists saves_select on public.saved_posters;
create policy saves_select on public.saved_posters for select using (user_id = auth.uid());

drop policy if exists saves_insert on public.saved_posters;
create policy saves_insert on public.saved_posters for insert with check (user_id = auth.uid());

drop policy if exists saves_delete on public.saved_posters;
create policy saves_delete on public.saved_posters for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- poster_views / poster_interactions
-- ----------------------------------------------------------------------------

drop policy if exists views_insert on public.poster_views;
create policy views_insert on public.poster_views
  for insert with check (viewer_id is null or viewer_id = auth.uid());

drop policy if exists views_select on public.poster_views;
create policy views_select on public.poster_views for select using (viewer_id = auth.uid());

drop policy if exists interactions_insert on public.poster_interactions;
create policy interactions_insert on public.poster_interactions
  for insert with check (user_id is null or user_id = auth.uid());

drop policy if exists interactions_select on public.poster_interactions;
create policy interactions_select on public.poster_interactions for select using (
  user_id = auth.uid()
  or public.is_staff()
  or exists (select 1 from public.posters p where p.id = poster_id and p.creator_id = auth.uid())
);

-- ----------------------------------------------------------------------------
-- follows
-- ----------------------------------------------------------------------------

drop policy if exists follows_select on public.follows;
create policy follows_select on public.follows for select using (true);

drop policy if exists follows_insert on public.follows;
create policy follows_insert on public.follows
  for insert with check (follower_id = auth.uid());

drop policy if exists follows_delete on public.follows;
create policy follows_delete on public.follows
  for delete using (follower_id = auth.uid());

-- ----------------------------------------------------------------------------
-- comments
-- ----------------------------------------------------------------------------

drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments for select using (
  deleted_at is null
  and exists (select 1 from public.posters p where p.id = poster_id)
);

drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert with check (
    user_id = auth.uid()
    and exists (select 1 from public.posters p where p.id = poster_id)
  );

drop policy if exists comments_update on public.comments;
create policy comments_update on public.comments
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments
  for delete using (user_id = auth.uid() or public.is_staff());

create or replace function public.trg_comments_protect()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_trusted_writer() then
    new.like_count  := old.like_count;
    new.reply_count := old.reply_count;
    new.user_id     := old.user_id;
    new.poster_id   := old.poster_id;
    new.parent_id   := old.parent_id;
    new.created_at  := old.created_at;
    if new.deleted_at is distinct from old.deleted_at then
      new.deleted_at := now();
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;

drop trigger if exists trg_comments_protect on public.comments;
create trigger trg_comments_protect before update on public.comments
  for each row execute function public.trg_comments_protect();

drop policy if exists comment_likes_select on public.comment_likes;
create policy comment_likes_select on public.comment_likes for select using (user_id = auth.uid());

drop policy if exists comment_likes_insert on public.comment_likes;
create policy comment_likes_insert on public.comment_likes
  for insert with check (user_id = auth.uid());

drop policy if exists comment_likes_delete on public.comment_likes;
create policy comment_likes_delete on public.comment_likes
  for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- conversations / participants / messages - participants only
-- ----------------------------------------------------------------------------

drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select using (auth.uid() in (user_a, user_b));

drop policy if exists conversations_insert on public.conversations;
create policy conversations_insert on public.conversations
  for insert with check (auth.uid() in (user_a, user_b));

drop policy if exists conversations_update on public.conversations;
create policy conversations_update on public.conversations
  for update using (auth.uid() in (user_a, user_b))
  with check (auth.uid() in (user_a, user_b));
-- no DELETE policy for regular users

drop policy if exists participants_select on public.conversation_participants;
create policy participants_select on public.conversation_participants
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b)
    )
  );

drop policy if exists participants_insert on public.conversation_participants;
create policy participants_insert on public.conversation_participants
  for insert with check (user_id = auth.uid());

drop policy if exists participants_update on public.conversation_participants;
create policy participants_update on public.conversation_participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.trg_participants_protect()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_trusted_writer() then
    new.conversation_id := old.conversation_id;
    new.user_id := old.user_id;
    new.joined_at := old.joined_at;
    if new.unread_count > 0 then
      new.unread_count := old.unread_count;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_participants_protect on public.conversation_participants;
create trigger trg_participants_protect before update on public.conversation_participants
  for each row execute function public.trg_participants_protect();

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select using (
  exists (select 1 from public.conversations c where c.id = conversation_id)
);

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (select 1 from public.conversations c where c.id = conversation_id)
  );

drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages
  for update using (sender_id = auth.uid()) with check (sender_id = auth.uid());

drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete using (sender_id = auth.uid());

-- ----------------------------------------------------------------------------
-- notifications
-- ----------------------------------------------------------------------------

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select using (user_id = auth.uid());

drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert with check (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- reports / throttle / moderation log
-- ----------------------------------------------------------------------------

drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports
  for select using (reporter_id = auth.uid() or public.is_staff());

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert with check (reporter_id = auth.uid());

drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports
  for update using (public.is_staff()) with check (public.is_staff());
-- no delete: report history is evidence

drop policy if exists action_throttle_own on public.action_throttle;
create policy action_throttle_own on public.action_throttle for select using (user_id = auth.uid());

drop policy if exists moderation_select on public.moderation_actions;
create policy moderation_select on public.moderation_actions for select using (public.is_staff());

drop policy if exists moderation_insert on public.moderation_actions;
create policy moderation_insert on public.moderation_actions
  for insert with check (public.is_staff() and moderator_id = auth.uid());
-- UPDATE / DELETE deliberately absent (also trigger-blocked)

-- ----------------------------------------------------------------------------
-- Grants: revoke anonymous access to anything private
-- ----------------------------------------------------------------------------

revoke all on public.user_preferences          from anon;
revoke all on public.recent_searches           from anon;
revoke all on public.action_throttle           from anon;

revoke insert, update, delete on public.moderation_actions from anon, authenticated;
revoke insert, update, delete on public.poster_applications from anon;
revoke insert, update, delete on public.poster_profiles    from anon, authenticated;
revoke insert, update, delete on public.user_badges        from anon, authenticated;
revoke insert, update          on public.categories        from anon;

revoke all on public.poster_locations           from anon;
revoke all on public.conversations              from anon;
revoke all on public.conversation_participants  from anon;
revoke all on public.messages                   from anon;
revoke all on public.notifications              from anon;
revoke insert, update, delete on public.reports from anon;

-- ============================================================================
-- 0008_realtime.sql
-- ============================================================================

-- =============================================================================
-- 0008_realtime.sql
-- The client subscribes to INSERTs on messages, notifications, comments and
-- posters (conversation live updates, the moderation badge, the comment
-- thread, feed changes). Subscriptions are silently inert until the table is
-- part of the supabase_realtime publication — add them idempotently.
--
-- Security note: the realtime server re-runs each subscriber's SELECT RLS
-- policies before emitting events (conversation membership for messages,
-- staff-only rows for moderation) — publication membership alone never
-- bypasses RLS, and INSERT-only subscriptions need no replica identity.
-- =============================================================================

do $$
declare
  t text;
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    create publication supabase_realtime;
  end if;

  foreach t in array array['messages', 'notifications', 'comments', 'posters']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname   = 'supabase_realtime'
        and schemaname = 'public'
        and tablename  = t
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        t
      );
    end if;
  end loop;
end $$;

-- ============================================================================
-- 0009_tap_counters.sql
-- ============================================================================

-- =============================================================================
-- 0009_tap_counters.sql
-- share_count / call_count / whatsapp_count had no writer: logInteraction()
-- inserts rows into poster_interactions (the analytics source of truth) but
-- nothing mirrored them into the posters columns that the trending score
-- reads (share_count * 5). Mirror the three tap kinds here.
--
-- SECURITY DEFINER (owner postgres) matters twice:
--   1. The UPDATE on posters fires trg_posters_protect, which reverts every
--      counter change unless is_trusted_writer() — that check reads
--      current_user, which is 'postgres' inside this function, so it passes.
--   2. The trigger works identically whether the row arrives through the
--      record_interaction RPC (already security definer) or a direct
--      authenticated insert.
--
-- Like/save/view/comment interactions are intentionally NOT handled here:
-- those counts come from their own sync triggers (poster_likes,
-- saved_posters, poster_views, comments).
-- =============================================================================

create or replace function public.sync_poster_tap_counters()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'share' then
    update public.posters set share_count = share_count + 1 where id = new.poster_id;
  elsif new.kind = 'call' then
    update public.posters set call_count = call_count + 1 where id = new.poster_id;
  elsif new.kind = 'whatsapp' then
    update public.posters set whatsapp_count = whatsapp_count + 1 where id = new.poster_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_poster_tap_counters on public.poster_interactions;
create trigger trg_poster_tap_counters after insert on public.poster_interactions
  for each row execute function public.sync_poster_tap_counters();

-- ============================================================================
-- 0010_message_reactions.sql
-- ============================================================================

-- =============================================================================
-- Poster - 0010_message_reactions.sql
-- Emoji reactions on direct messages: one row per user per emoji per message.
-- RLS mirrors the `messages` pattern — the subquery against `messages` pulls
-- in its conversation policy, so only participants of the thread can read or
-- add reactions, and a reaction can never name a message the viewer cannot
-- see. The realtime server re-runs this same SELECT policy before emitting
-- events, so subscribers only receive rows they are allowed to read.
-- =============================================================================

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists idx_message_reactions_message
  on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

drop policy if exists message_reactions_select on public.message_reactions;
create policy message_reactions_select on public.message_reactions for select using (
  exists (select 1 from public.messages m where m.id = message_id)
);

drop policy if exists message_reactions_insert on public.message_reactions;
create policy message_reactions_insert on public.message_reactions
  for insert with check (
    user_id = auth.uid()
    and exists (select 1 from public.messages m where m.id = message_id)
  );

drop policy if exists message_reactions_delete on public.message_reactions;
create policy message_reactions_delete on public.message_reactions
  for delete using (user_id = auth.uid());

-- Realtime (same idempotent pattern as 0008): the conversation view
-- subscribes to reaction toggles so both sides see them land live.
do $$
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    create publication supabase_realtime;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname   = 'supabase_realtime'
      and schemaname = 'public'
      and tablename  = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

-- ============================================================================
-- 0011_open_posting.sql
-- ============================================================================

-- =============================================================================
-- Poster - 0011_open_posting.sql
-- Three changes the app code now depends on:
--
-- 1. handle_new_user: email local parts longer than 30 characters were not
--    truncated, so the generated username violated username_format
--    (^[a-z0-9_]{3,30}$), the profiles insert raised, and Supabase Auth
--    answered signup with 500 {"code":"23514"} (gate r8). Truncate to the
--    limit before the < 3 fallback and keep de-duplication inside it.
-- 2. Open posting: the creator application gate is gone. posters_insert RLS
--    and the publish guard now only require that you publish as yourself;
--    the spoof check and the 20/day rate limit stay.
-- 3. Multi-photo notices: posters.image_paths holds every photo (cover
--    first); image_path keeps pointing at the cover for old readers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Signup username: truncate to the 30-character limit
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_username text;
  v_name text;
begin
  v_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(coalesce(new.email,''), '@', 1)
  );

  v_username := left(lower(regexp_replace(coalesce(
    new.raw_user_meta_data->>'user_name',
    new.raw_user_meta_data->>'preferred_username',
    split_part(coalesce(new.email,''), '@', 1)
  ), '[^a-z0-9_]', '', 'g')), 30);

  if length(v_username) < 3 then
    v_username := 'user_' || substr(md5(new.id::text), 1, 12);
  end if;

  -- De-duplicate without ever leaving the 30-character limit: re-hash the
  -- tail so the loop keeps producing fresh candidates instead of growing.
  while exists (select 1 from public.profiles where username = v_username) loop
    v_username := left(v_username, 24)
                   || substr(md5(v_username || new.id::text || clock_timestamp()::text), 1, 6);
  end loop;

  insert into public.profiles (id, username, full_name, avatar_url, created_at)
  values (
    new.id,
    v_username,
    left(v_name, 80),
    new.raw_user_meta_data->>'avatar_url',
    now()
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Open posting: any signed-in member may insert their own notice
-- -----------------------------------------------------------------------------
drop policy if exists posters_insert on public.posters;
create policy posters_insert on public.posters
  for insert with check (creator_id = auth.uid());

create or replace function public.trg_posters_publish_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- RLS on public.posters already enforces creator_id = auth.uid() for the
  -- anon/authenticated roles, so this only guards against spoofed creators.
  -- Trusted writers (postgres/service_role: migrations, seeds, cron) insert on
  -- behalf of users and must not be blocked: auth.uid() is null for them.
  if not public.is_trusted_writer() and new.creator_id <> auth.uid() then
    raise exception 'publish_not_allowed';
  end if;

  if not public.check_rate_limit('poster_create', 20, 86400) then
    raise exception 'rate_limited';
  end if;

  if new.published_at is null and new.status = 'active' then
    new.published_at := now();
  end if;

  if new.expires_at is null and new.status = 'active' then
    new.expires_at := now() + interval '30 days';
  end if;

  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Multi-photo notices: image_paths (cover first), image_path = cover
-- -----------------------------------------------------------------------------
alter table public.posters
  add column if not exists image_paths text[] not null default '{}';

update public.posters
   set image_paths = array[image_path]
 where image_path is not null
   and image_paths = '{}';

-- ============================================================================
-- 0012_news_category.sql
-- ============================================================================

-- =============================================================================
-- Poster - 0012_news_category.sql
-- News: a twenty-fourth category for reported local news — ward updates,
-- city-hall notices, service disruptions. sort_order 0 pins it to the head
-- of the rail; the crimson swatch keeps it on the departure-board palette.
-- =============================================================================

insert into public.categories (slug, name, name_ne, icon, color, sort_order)
values ('news', 'News', 'समाचार', 'newspaper', '#b91c1c', 0)
on conflict (slug) do nothing;

