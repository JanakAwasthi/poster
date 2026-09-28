-- =============================================================================
-- 0009_tap_counters.sql
-- share_count / call_count / whatsapp_count had no writer: logInteraction()
-- inserts rows into poster_interactions (the analytics source of truth) but
-- nothing mirrored them into the posters columns that the trending score
-- reads (share_count * 5). Mirror the three tap kinds here.
--
-- SECURITY DEFINER (owner postgres) matters twice:
--   1. The UPDATE on posters fires trg_posters_protect, which reverts every
--      counter change unless is_trusted_writer() — that check reads
--      current_user, which is 'postgres' inside this function, so it passes.
--   2. The trigger works identically whether the row arrives through the
--      record_interaction RPC (already security definer) or a direct
--      authenticated insert.
--
-- Like/save/view/comment interactions are intentionally NOT handled here:
-- those counts come from their own sync triggers (poster_likes,
-- saved_posters, poster_views, comments).
-- =============================================================================

create or replace function public.sync_poster_tap_counters()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'share' then
    update public.posters set share_count = share_count + 1 where id = new.poster_id;
  elsif new.kind = 'call' then
    update public.posters set call_count = call_count + 1 where id = new.poster_id;
  elsif new.kind = 'whatsapp' then
    update public.posters set whatsapp_count = whatsapp_count + 1 where id = new.poster_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_poster_tap_counters on public.poster_interactions;
create trigger trg_poster_tap_counters after insert on public.poster_interactions
  for each row execute function public.sync_poster_tap_counters();
