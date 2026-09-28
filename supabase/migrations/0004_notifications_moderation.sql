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
