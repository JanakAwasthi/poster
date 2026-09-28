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
