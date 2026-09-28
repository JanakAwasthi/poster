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
