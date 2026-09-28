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
