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
