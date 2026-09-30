-- =============================================================================
-- 0008_realtime.sql
-- The client subscribes to INSERTs on messages, notifications, comments and
-- posters (conversation live updates, the moderation badge, the comment
-- thread, feed changes). Subscriptions are silently inert until the table is
-- part of the supabase_realtime publication — add them idempotently.
--
-- Security note: the realtime server re-runs the SELECT RLS policies of each
-- subscriber before emitting events (conversation membership for messages,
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
