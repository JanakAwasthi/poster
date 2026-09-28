# Poster — Setup Checklist

Rules: **never mark something complete unless it has been verified.**
Update this file as setup progresses.

## Backend project
- [ ] Supabase account created / signed in — `https://supabase.com/`
- [ ] Supabase project `Poster` created, region chosen for Nepal latency
- [ ] `NEXT_PUBLIC_SUPABASE_URL` copied into `.env.local`
- [ ] `NEXT_PUBLIC_SUPABASE_ANON_KEY` copied into `.env.local`
- [ ] `SUPABASE_SERVICE_ROLE_KEY` copied into `.env.local` (SERVER ONLY)
- [ ] Health check passes: `http://localhost:3000/api/health`

## Database
- [ ] Extensions enabled (`pgcrypto`, `pg_cron`, `pg_trgm`)
- [ ] Migration `0001` applied
- [ ] Migration `0002` applied
- [ ] Migration `0003` applied
- [ ] Migration `0004` applied
- [ ] Migration `0005` applied (triggers/functions)
- [ ] Migration `0006` applied (row-level security)
- [ ] Table Editor shows all tables with RLS enabled
- [ ] Seed data loaded (`supabase/seed.sql`)

## Authentication
- [ ] Email/password sign-up works
- [ ] Sign-in works
- [ ] Sign-out works
- [ ] Password recovery email works
- [ ] Session persists across refresh
- [ ] Auth route protection verified (unauthenticated → `/login`)

## Google login
- [ ] Google Cloud project `Poster` created
- [ ] OAuth consent screen configured (External, email/openid/profile scopes)
- [ ] Test users added (or app published)
- [ ] OAuth client ID created (Web application)
- [ ] Authorized JavaScript origin `http://localhost:3000` added
- [ ] Authorized redirect URI `https://<ref>.supabase.co/auth/v1/callback` added
- [ ] Client ID + secret pasted into Supabase → Authentication → Sign In / Providers → Google
- [ ] **Continue with Google** verified end-to-end

## Storage
- [ ] Bucket `posters` created (private, 8 MB, jpeg/png/webp/avif)
- [ ] Bucket `avatars` created (private, 2 MB, jpeg/png/webp)
- [ ] Bucket `evidence` created (private, 5 MB)
- [ ] Poster image upload verified in-app
- [ ] Avatar upload verified in-app

## Realtime
- [x] Realtime enabled for `messages`, `notifications`, `comments`, `posters` (counters)
- [x] Two-session chat test passed
- [x] Typing indicator works
- [x] Presence works
- [x] Notification badge updates live

## Email (if used)
- [ ] Resend account created
- [ ] Sending domain added + DNS records verified (production)
- [ ] `RESEND_API_KEY` in `.env.local` (SERVER ONLY)
- [ ] `EMAIL_FROM` set
- [ ] Test email received after a moderation decision

## Maps
- [ ] Leaflet loads tiles at `/map`
- [ ] Nominatim search works
- [ ] Current-location button works
- [ ] Marker drag works in the composer
- [ ] Location privacy redaction verified server-side (exact vs approximate vs area)

## Environment variables
- [x] `.env.local` created from `.env.example`
- [x] All PUBLIC variables filled
- [ ] All SERVER ONLY variables filled (email trio pending — see Email section)
- [x] `.env.local` confirmed git-ignored (`.env*` in `.gitignore`)
- [x] No secret present in any `NEXT_PUBLIC_*` variable (anon key role claim = `anon`; service key absent)

## Local connection
- [x] `npm install` succeeds
- [ ] `npm run dev` starts
- [x] `npm run lint` passes
- [x] `npm run typecheck` passes
- [x] `npm run build` passes
- [x] `npm run test` passes

## Security policies
- [ ] User A cannot edit User B's poster (server-enforced)
- [ ] User A cannot delete User B's comment
- [ ] User A cannot read User B's private conversation
- [ ] User A cannot modify another user's saved items
- [ ] Normal users cannot reach `/admin`
- [ ] Unapproved users cannot publish
- [ ] Hidden coordinates are not leaked to non-owners
- [ ] No service secret reachable from the browser bundle

## Production deployment
- [ ] Repository pushed to GitHub
- [ ] Vercel project imported
- [ ] All environment variables added on Vercel
- [ ] First deploy succeeds
- [ ] `NEXT_PUBLIC_SITE_URL` set to production URL
- [ ] Supabase → Authentication → URL Configuration updated (Site URL + `/**` redirect)
- [ ] Google OAuth → Authorized JavaScript origin includes production URL
- [ ] Google login works in production
- [ ] Realtime works in production
- [ ] Storage upload works in production
- [ ] Map + geocoding works in production
- [ ] Email works in production
- [ ] Custom domain (optional) configured + SSL active
