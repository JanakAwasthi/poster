-- =============================================================================
-- Poster - 0013_verification_requests.sql
-- Verification badge requests: members submit a note explaining why they
-- deserve the badge, staff approve or reject from the moderation desk.
-- Approval flips profiles.is_verified from the server action (service role
-- passes trg_profiles_protect); this table keeps the request note, the review
-- trail, and one open request per member.
-- =============================================================================

create table if not exists public.verification_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  note         text not null check (char_length(note) between 20 and 1000),
  status       application_status not null default 'pending',
  review_note  text,
  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint verification_requests_status check (status in ('pending', 'approved', 'rejected'))
);

create index if not exists idx_verification_requests_status
  on public.verification_requests (status, created_at desc);
create index if not exists idx_verification_requests_user
  on public.verification_requests (user_id, created_at desc);
create unique index if not exists uq_verification_requests_one_pending
  on public.verification_requests (user_id) where status = 'pending';

drop trigger if exists trg_verification_requests_touch on public.verification_requests;
create trigger trg_verification_requests_touch before update on public.verification_requests
  for each row execute function public.set_updated_at();

alter table public.verification_requests enable row level security;

drop policy if exists verification_requests_select on public.verification_requests;
create policy verification_requests_select on public.verification_requests
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists verification_requests_insert on public.verification_requests;
create policy verification_requests_insert on public.verification_requests
  for insert with check (user_id = auth.uid());

drop policy if exists verification_requests_update on public.verification_requests;
create policy verification_requests_update on public.verification_requests
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists verification_requests_delete on public.verification_requests;
create policy verification_requests_delete on public.verification_requests
  for delete using (user_id = auth.uid() and status = 'pending');

revoke all on public.verification_requests from anon;
