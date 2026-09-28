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
