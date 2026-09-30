-- ============================================================================
-- Poster - 0014_soft_delete_comment.sql
-- Track the author soft-delete RPC the web app has always called
-- ============================================================================
--
-- D1: src/lib/actions/comments.ts (deleteComment) calls
--     rpc('soft_delete_comment', { p_comment_id }) and database.types.ts
--     declares it, but no tracked migration ever created it. The function
--     exists only in the live database (verified by
--     scripts/probe-mobile-backend.mjs on 2026-09-29), so a fresh
--     environment applying only the tracked migrations would break comment
--     deletion.
--
-- This migration is existence-guarded: on a database that already has the
-- function it is a no-op, so applying it cannot change production behaviour.
-- The body below is the verbatim live definition, captured 2026-09-29 via
-- pg_get_functiondef (MOBILE_STATUS.md, A2), so fresh environments get
-- exactly what production runs. Live semantics:
--   * calling with no session raises 'not authenticated' (errcode 42501);
--   * the WHERE matches only the caller's own not-yet-deleted rows, so a
--     non-owner or a re-delete matches zero rows and raises 'not allowed'
--     (errcode 42501) — the caller never reports a delete that did not
--     happen;
--   * deleted_at is set once (now()), keeping the original timestamp.
--
-- SECURITY DEFINER (owner: postgres) bypasses RLS, so the update re-checks
-- ownership itself. Inside the function current_user is 'postgres', so
-- trg_comments_protect's is_trusted_writer() branch is skipped and
-- deleted_at is written exactly as set here. comment_count only reacts to
-- INSERT/DELETE, so soft deletion never changes counts.

do $do$
begin
  if exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'soft_delete_comment'
  ) then
    return; -- live database already has it: never overwrite production
  end if;

  execute $fn$
    create function public.soft_delete_comment(p_comment_id uuid)
    returns void language plpgsql security definer set search_path = '' as $body$
    begin
      if auth.uid() is null then
        raise exception 'not authenticated' using errcode = '42501';
      end if;

      update public.comments
        set deleted_at = now()
      where id = p_comment_id
        and user_id = auth.uid()
        and deleted_at is null;

      if not found then
        raise exception 'not allowed' using errcode = '42501';
      end if;
    end;
    $body$
  $fn$;
end $do$;
