# Poster — Security

Security is enforced **in the database and on the server**. The UI is a convenience layer,
never the authority.

---

## 1. Threat model (what Poster defends against)

| Threat | Defence |
| --- | --- |
| Reading/writing another user's rows | RLS policies on every table |
| Privilege escalation (user → moderator) | `role` column is not client-writable; staff paths use service role behind server checks |
| Unapproved users publishing | `trg_publish_guard` BEFORE INSERT — DB rejects it |
| Leaking hidden coordinates | Redaction happens in a DB trigger; exact coords live in a separate table with owner-only RLS |
| Service key leakage | `SUPABASE_SERVICE_ROLE_KEY` only in server env; imported through `server-only` modules; never in `NEXT_PUBLIC_*` |
| XSS | React auto-escaping; no `dangerouslySetInnerHTML` on user content; CSP headers in `next.config.ts` |
| SQL injection | Parameterised queries / supabase-js builders only; no string-built SQL from user input |
| Malicious uploads | Server-side MIME + magic-byte + size checks, random filenames, private buckets, served via `/api/image` with authz |
| Oversized uploads | 8 MB posters / 2 MB avatars, enforced server-side after client compression |
| Report abuse | Unique reporter/target pair, rate limiting, weighted scoring, human review, no auto-delete |
| Brute force | Supabase Auth rate limits + email verification + optional CAPTCHA later |
| Spam | Rate limits on post/comment/message creation (DB throttle tables) |
| Object-level authorization (IDOR) | Every mutation is `... .eq('user_id', user.id)` **and** has an RLS policy that repeats it |
| Private data leakage | No precise device location is ever persisted; phone numbers hidden by preference |
| Clickjacking / MIME sniffing | Security headers (below) |

---

## 2. Row-Level Security

`0006_rls.sql` enables RLS on **every** table and adds only the policies each role needs.
Summary:

| Table | anon read | user read | write |
| --- | --- | --- | --- |
| profiles | ✓ (public fields) | ✓ | own row only; `role` never updatable by client |
| user_preferences / recent_searches / user_blocks | ✗ | own | own |
| user_badges | ✗ | own + public profiles | **none** (system only) |
| poster_applications | ✗ | own | insert own while none pending; **no update** (staff only) |
| poster_profiles | ✗ | public | **none** (system only) |
| categories | ✓ | ✓ | staff only |
| posters (active, public) | ✓ | ✓ | creator, staff; publish guard |
| poster_locations | ✗ | **owner or staff** | owner (via trigger) |
| poster_likes / saved_posters | ✗ | own | own; PK prevents duplicates |
| poster_views / poster_interactions | ✗ | own rows | insert own |
| comments | ✓ (non-deleted) | ✓ | author; soft delete |
| comment_likes | ✗ | own | own |
| conversations | ✗ | **participants only** | participants |
| conversation_participants | ✗ | own | own (last_read_at) |
| messages | ✗ | **participants only** | sender, participants only (insert) |
| notifications | ✗ | own | own (mark read) |
| reports | ✗ | own | insert (validated + throttled) |
| moderation_actions | ✗ | staff | staff insert; **no update/delete ever** |
| follows | ✗ | own | own |

Helper functions used by policies are `SECURITY DEFINER` and `SET search_path = ''` so they
cannot be hijacked or cause policy recursion.

---

## 3. Authentication

- Session in an **HTTP-only, Secure, SameSite=Lax** cookie via `@supabase/ssr`.
- No token in `localStorage`, no token in URLs.
- Middleware refreshes the session and guards routes on every request.
- Password recovery: `/forgot-password` → Supabase email → `/reset-password`.
- Email verification enabled by default in Supabase; Google sign-in skips it (already verified).
- OAuth state/PKCE handled by Supabase; `next`/`redirectTo` is restricted to
  `NEXT_PUBLIC_SITE_URL` so open-redirect is impossible.

---

## 4. Secret handling

| Secret | Where it lives | Where it must never be |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local`, Vercel env | browser, logs, git, client bundles |
| Google OAuth **client secret** | Supabase dashboard only | `.env.local`, code, chat |
| DB password | password manager | code, chat |
| `RESEND_API_KEY` | `.env.local`, Vercel env | browser, git |
| `VIEW_HASH_SECRET` | `.env.local` | browser |

`.env.local` and `.env*.local` are in `.gitignore`. A pre-commit check (see
`scripts/check-secrets.mjs`) fails if a known secret pattern is staged.

---

## 5. Upload safety

1. Client compresses (max 8 MB, strips EXIF via canvas re-encode).
2. Client checks MIME + size for instant feedback.
3. **Server** (`/api/upload`) re-checks: extension ↔ MIME consistency, magic bytes
   (`FF D8 FF` JPEG, `89 50 4E 47` PNG, `RIFF…WEBP`, `ftypavif`), size ≤ limit.
4. Filename is a fresh UUID + sanitized extension — never user-controlled.
5. Buckets are **private**; images are served by `/api/image` which authorises per request.
6. Old object deleted when replaced; orphans pruned by cron.

---

## 6. Location privacy

- Exact coordinates are stored in `poster_locations` (owner + staff only).
- `posters.lat/lng` are the redacted values written by trigger:
  `exact` → unchanged · `approximate` → deterministic ±~300 m · `area` → locality centroid.
- No API returns exact coordinates to non-owners. Verified by test in §8.
- Device geolocation is used in memory only and never persisted.

---

## 7. Rate limiting

| Action | Limit | Mechanism |
| --- | --- | --- |
| reports | 10 / hour / user | `report_throttle` table, DB-enforced |
| poster create | 20 / day / user | DB check on `posters` insert |
| comments | 30 / 10 min | DB check |
| messages | 60 / min | DB check |
| auth attempts | Supabase default | Supabase Auth |

Exceeding a limit returns a friendly message; raw backend errors are never shown.

---

## 8. Security test matrix (must pass)

Run with two logged-in browsers (A = normal user, B = owner, M = moderator).

| # | Test | Expected |
| --- | --- | --- |
| 1 | A `PATCH /rest/v1/posters?id=<B's poster>` | 0 rows updated / 403 |
| 2 | A `DELETE /rest/v1/comments?id=<B's comment>` | 0 rows / 403 |
| 3 | A `GET /rest/v1/messages?conversation_id=<B's private convo>` | empty / 403 |
| 4 | A `PATCH /rest/v1/saved_posters?user_id=<B>` | 0 rows |
| 5 | A opens `/admin` | redirected / 403 |
| 6 | A (not approved) `POST /rest/v1/posters` | DB error `publish_not_allowed` |
| 7 | A `GET /rest/v1/poster_locations?poster_id=<approximate poster>` | empty, **unless** A is the owner |
| 8 | View page source / Network on `/poster/<id>` | no `service_role`, no exact coords for approximate/area posters |
| 9 | A reports B twice | second insert rejected (unique) |
| 10 | A files 11 reports in an hour | 11th rejected (throttle) |
| 11 | B blocks A → A's comment on B's poster | hidden from B and from public feed ordering |
| 12 | M hides B's poster | gone for everyone, still visible to M/B in manage view |

Automated equivalents live in `tests/security.test.ts` where pure logic is involved
(weight scoring, redaction maths, throttle), and the rest is this manual script.

---

## 9. Headers (`next.config.ts`)

`Content-Security-Policy` (default-src 'self'; img-src 'self' data: blob: https:; connect-src
'self' https://\*.supabase.co wss://\*.supabase.co https://tile.openstreetmap.org
https://nominatim.openstreetmap.org), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self)`,
`Strict-Transport-Security` in production.

---

## 10. Responsible disclosure

If you find a vulnerability, open a private security advisory on the repository — do not file
a public issue with exploit details.
