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
