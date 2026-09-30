-- =============================================================================
-- Poster - 0015_push_tokens.sql
-- Push device tokens (spec 48, D11): one row per device, multiple devices
-- per user. The Android app upserts its Expo push token on sign-in and
-- deletes it on logout under its own RLS; the server-side dispatch endpoint
-- (POST /api/push/dispatch, secret-gated, triggered by a Database Webhook on
-- notifications INSERT) reads tokens with the service role and removes
-- tokens Expo reports as unregistered. No push credentials ever ship in the
-- APK - registration is an RLS-scoped write by the signed-in user.
-- =============================================================================

create table if not exists public.push_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  token      text not null,
  platform   text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_tokens_platform check (platform in ('android', 'ios', 'web'))
);

create unique index if not exists uq_push_tokens_user_token
  on public.push_tokens (user_id, token);
create index if not exists idx_push_tokens_user
  on public.push_tokens (user_id);

drop trigger if exists trg_push_tokens_touch on public.push_tokens;
create trigger trg_push_tokens_touch before update on public.push_tokens
  for each row execute function public.set_updated_at();

alter table public.push_tokens enable row level security;

drop policy if exists push_tokens_select on public.push_tokens;
create policy push_tokens_select on public.push_tokens
  for select using (user_id = auth.uid());

drop policy if exists push_tokens_insert on public.push_tokens;
create policy push_tokens_insert on public.push_tokens
  for insert with check (user_id = auth.uid());

drop policy if exists push_tokens_update on public.push_tokens;
create policy push_tokens_update on public.push_tokens
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists push_tokens_delete on public.push_tokens;
create policy push_tokens_delete on public.push_tokens
  for delete using (user_id = auth.uid());
