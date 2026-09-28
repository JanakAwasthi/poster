# Poster — Architecture

## 1. Shape of the system

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (Next.js client components)                           │
│  feed · composer · map · chat · notifications · admin          │
└───────────────┬───────────────────────────────┬─────────────────┘
                │ HTTPS (anon key + JWT cookie)  │ Leaflet tiles (OSM)
┌───────────────▼───────────────────────────────▼─────────────────┐
│  Next.js 16 (App Router)                                        │
│  • Server Components read data (server client, service role      │
│    never leaves the server)                                     │
│  • Route Handlers: /api/health, /api/image, /api/upload,        │
│    /api/interactions, /api/geocode                              │
│  • Middleware: session refresh + route guards                   │
└───────────────┬─────────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────────┐
│  Supabase                                                       │
│  PostgreSQL + RLS ── Storage (posters/avatars/evidence)         │
│  Auth (email + Google) ── Realtime (postgres_changes, presence) │
│  pg_cron (expiration, cleanup)                                  │
└─────────────────────────────────────────────────────────────────┘
                │
        Resend (optional transactional email)
```

**One backend.** No Firebase, no custom API server, no queue worker container.

---

## 2. Folder structure

```
poster/
├── README.md  SETUP.md  SETUP_CHECKLIST.md
├── ARCHITECTURE.md  DATABASE.md  SECURITY.md
├── .env.example
├── supabase/
│   ├── migrations/
│   │   ├── 0001_core.sql
│   │   ├── 0002_posters.sql
│   │   ├── 0003_social.sql
│   │   ├── 0004_notifications_moderation.sql
│   │   ├── 0005_functions_triggers.sql
│   │   └── 0006_rls.sql
│   └── seed.sql
├── src/
│   ├── app/
│   │   ├── layout.tsx               root layout, theme, providers, toasts
│   │   ├── page.tsx                 logged-out landing (signature hero)
│   │   ├── api/                     health · image · upload · geocode
│   │   ├── (auth)/                  sign-in · sign-up · forgot · callback
│   │   ├── (feed)/home              For You / Nearby / Latest / Trending
│   │   ├── explore  map  categories search
│   │   ├── poster/[id]              detail page + SEO
│   │   ├── saved  messages  notifications  profile/[id]  settings
│   │   ├── poster-mode/             apply · create · manage (studio)
│   │   └── admin/                   moderation panel
│   ├── components/
│   │   ├── ui/                      button · input · modal · drawer · toast …
│   │   ├── poster/                  PosterCard · Composer · CommentSection …
│   │   ├── chat/  map/  layout/  home/
│   │   └── providers/
│   ├── lib/
│   │   ├── supabase/                client.ts · server.ts · admin.ts · middleware.ts
│   │   ├── validation/              zod schemas
│   │   ├── utils.ts  constants.ts  categories.ts  badges.ts
│   │   └── share.ts  format.ts
│   ├── hooks/                       useFeed · useRealtime · usePresence …
│   └── types/                       db types, domain types
└── tests/                           vitest units for pure logic
```

---

## 3. Authentication flow

1. **Email/password** — Supabase `signUp` / `signInWithPassword`. Session stored in an
   HTTP-only cookie by `@supabase/ssr` (no localStorage token).
2. **Google** — `signInWithOAuth({ provider: 'google', options: { redirectTo }})`.
   Google → `https://<ref>.supabase.co/auth/v1/callback` → Supabase → `/auth/callback`
   → code exchanged for session cookie.
3. **Middleware** (`src/proxy.ts` / middleware) refreshes the cookie on every request and
   redirects unauthenticated users on protected routes.
4. **Server Components** create a cookie-bound server client and read the user safely.
5. **Server-only route handlers** (admin, email, moderation) use the **service-role** client
   *inside* `if (!isModerator) return 403` guards. The service-role key is never imported by
   any file reachable from a client component (enforced by `server-only` package import).

Route protection matrix:

| Route | Anonymous | User | Poster (approved) | Moderator |
| --- | --- | --- | --- | --- |
| `/`, `/explore`, `/map`, `/poster/[id]`, `/profile/[id]`, `/categories` | ✓ | ✓ | ✓ | ✓ |
| `/home`, `/saved`, `/messages`, `/notifications`, `/settings` | →`/sign-in` | ✓ | ✓ | ✓ |
| `/poster-mode/create`, `/poster-mode/manage` | →`/sign-in` | →apply | ✓ | ✓ |
| `/admin` | →`/sign-in` | →403 | →403 | ✓ |

---

## 4. User roles

Stored in `profiles.role`: `user` | `moderator` | `admin`.
`poster_profiles.status`: `pending` | `approved` | `rejected` | `suspended`.

- **user** — consumes everything, cannot publish.
- **contributor** = `poster_profiles.status = 'approved'` → may create/edit own posters,
  sees Creator Studio.
- **moderator / admin** — `/admin` panel. `admin` additionally manages categories and roles.

`is_contributor(uid)` and `is_staff(uid)` are SECURITY DEFINER SQL functions so RLS policies
never recurse into `profiles`.

---

## 5. Poster Mode

`poster_applications` holds every submission (name, phone, photo, city/municipality,
organization, occupation, reason, links) with `status`, `reviewed_by`, `reviewed_at`,
`review_note`. A trigger promotes an approved application into `poster_profiles` and sets
`profiles.role` capabilities. Rejection/suspension reverses publishing rights immediately
because publish permission is checked **in the database on insert**, not in the UI.

---

## 6. Realtime architecture

Channels and their payloads:

| Channel | Transport | Purpose |
| --- | --- | --- |
| `chat:{conversationId}` | `postgres_changes` INSERT on `messages` | live messages |
| `chat:{conversationId}:typing` | `presence` | typing indicator + online dot |
| `notifications:{userId}` | `postgres_changes` INSERT/UPDATE on `notifications` | live badge |
| `inbox:{userId}` | `postgres_changes` INSERT on `messages` (RLS-scoped, no filter) | live unread-conversations badge |
| `poster:{posterId}` | `postgres_changes` on `comments` | live comments |
| `poster:{posterId}:stats` | `postgres_changes` UPDATE on `posters` | live like/save counters |
| `feed` | `postgres_changes` on `posters` (INSERT/UPDATE) | new posters arrive |

Rules:
- **One owner component per topic.** A channel's `postgres_changes` join payload is
  snapshotted at `subscribe()`: all bindings must be registered before subscribing, and a
  second component that reuses `client.channel(topic)` would silently never receive them.
- Subscriptions are created in client components only, always torn down on unmount.
- Every subscription is filtered by the narrowest possible `filter:` (RLS still applies
  server-side — realtime respects policies).
- Local state updates **optimistically**, then reconciles from the event; if the event and
  local state disagree, the server wins.
- Unread counts are never stored in React state alone: they are re-read from
  `conversation_participants.unread_count` after every event (`router.refresh()` from the
  header channels).
- Reconnect: the `subscribe` callback fires `SUBSCRIBED` on every (re)join — the first is
  skipped, later ones re-fetch what was missed (`loadMessagesSince` for chat, first feed
  page for the wall, `router.refresh()` for badges). There is no client-side `onOpen`
  event. Postgres channels pass `config.postgres_changes_options.wait` so `SUBSCRIBED`
  lands only after the server confirms replication — closing the window where a fetch
  could snapshot before the subscription starts streaming.

---

## 7. Storage architecture

- Buckets `posters`, `avatars`, `evidence` — **private**.
- Upload path: `client-side compression (browser-image-compression) → MIME + size validation →
  unique filename (crypto UUID + extension) → POST /api/upload → server re-validates MIME,
  magic bytes and size → `admin.storage.from(bucket).upload()` → returned path`.
- Images are served through `/api/image?bucket=&path=` which verifies the path and, for
  private poster images, that the poster is publicly visible (or the viewer is the owner).
- Cleanup: replacing an image deletes the old object; a scheduled job removes orphaned
  objects older than 24 h.
- Retry: upload retries with backoff twice; failures surface a toast with a Retry action.

---

## 8. Map architecture

- **Leaflet** + OSM raster tiles (`NEXT_PUBLIC_MAP_TILE_URL`).
- Data flow for a poster's coordinates is **privacy-preserving by construction**:

```
composer collects exact (lat, lng)
        │
        ▼
POST insert into `posters`
        │  BEFORE INSERT/UPDATE trigger:
        │   • stores TRUE coords in `poster_locations` (RLS: owner + staff only)
        │   • writes REDACTED coords into posters.lat / posters.lng
        ▼
every read path (feed, detail, API, realtime) sees only posters.lat/lng
```

| `location_privacy` | published coordinate |
| --- | --- |
| `exact` | exact |
| `approximate` | deterministic jitter ~300 m (stable per poster) |
| `area` | centroid of the locality/municipality |

The browser **never receives exact coordinates for a non-exact poster** — redaction is in
Postgres, not CSS. Owners can still read their own exact point from `poster_locations`.

- Nearby: `nearby_posters(lat, lng, radius_m)` RPC using an indexed bounding-box prefilter
  + `earth_distance`/haversine ordering.
- Features: clustering (`leaflet.markercluster`-style grouping implemented lightweight),
  search via debounced Nominatim, "use my location", draggable pin, exact / approximate /
  area modes in the composer.

**User location privacy:** Poster stores only `city` / `municipality` / `area` preferences in
`user_preferences`. A precise device fix is used transiently in memory (to centre the map or
compute "nearby") and is **never written** to the database.

---

## 9. Moderation architecture

- Users file `reports` (`target_type` = poster | comment | user; 11 reasons; details;
  optional evidence image).
- **Abuse prevention (no "5 flags = delete"):**
  - unique `(reporter_id, target_type, target_id)` — no duplicate reports;
  - reporter must be an authenticated, verified, sufficiently old account;
  - per-report **weight** = f(account age, past accepted reports, past false reports,
    prior strikes) computed in SQL;
  - rate limit: max N open reports per user per hour (`report_throttle`);
  - a target is never auto-actioned — it enters the **queue** with a score, and a human
    decides;
  - suspicious bursts (many reports from young accounts) flag the *reporters*, not the target.
- Moderator actions write to `moderation_actions` (immutable audit log: who, what, target,
  reason, metadata, timestamp). Poster hide/restore/remove and user suspend/restore are all
  applied **in the database** so RLS enforces the result everywhere.
- Blocking (`user_blocks`) hides content both ways: comments, chat, discovery, profile.

---

## 10. Notification architecture

Row inserted into `notifications` by SQL triggers (like, comment, reply, save, message,
application approved/rejected, moderation outcome, expiration warning).

- Delivered live over `notifications:{userId}`.
- Unread count = `count(*) where read_at is null`, indexed.
- Per-type opt-out in `user_preferences.notification_prefs`; triggers respect it.
- Digest/expiration warnings produced by `pg_cron`.

---

## 11. Background jobs (pg_cron)

| Schedule | Job |
| --- | --- |
| every 15 min | `job_archive_expired_posters()` — set status `expired`, notify owners |
| hourly | `job_cleanup_orphan_uploads()` — remove storage objects with no referencing row |
| daily 03:00 | `job_prune_notifications()` — delete read notifications older than 90 days |
| daily | `job_badges()` — recompute system-controlled badges |

Jobs run inside Postgres, so there is no extra server to host or pay for. Storage cleanup
calls a Supabase Edge Function via `net.http_post` (optional — skipped gracefully if the
extension is unavailable).

---

## 12. Feed architecture

Feeds are **never** "select everything". Each tab is a server action with keyset
pagination (`created_at, id < cursor`), returning 12 rows:

| Tab | Ordering |
| --- | --- |
| For You | engagement score from followed categories/areas + recent interactions |
| Nearby | distance from `user_preferences` city/area (or transient device fix) |
| Latest | `created_at desc` |
| Trending | `(like+comment+save+view weight) / hours_since_publish` over 48 h |

Rendering: `<PosterGrid>` with IntersectionObserver infinite scroll, skeleton cards while
loading, `content-visibility: auto`, `<img loading="lazy" decoding="async">` with
Next/Image-style responsive sizing, and optimistic like/save that rolls back on error.

---

## 13. Testing strategy

| Layer | Tool | Coverage |
| --- | --- | --- |
| Pure logic | **vitest** | redaction, scoring, feed ranking, zod schemas, formatters |
| Build correctness | `tsc --noEmit` + `next build` | all routes compile |
| Lint | eslint (next + core-web-vitals) | correctness |
| Realtime (manual, mandatory) | two browsers | §68 script in README |
| Security (manual, mandatory) | two users + curl | §69 script in SECURITY.md |

Automated RLS tests would need a service-role harness; Poster ships SQL assertions in
`supabase/migrations/0006_rls.sql` comments plus the manual matrix in SECURITY.md.

---

## 14. Environment variables

See `.env.example`. PUBLIC = `NEXT_PUBLIC_*` (browser). SERVER ONLY =
`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `VIEW_HASH_SECRET`.

---

## 15. External services (minimum set)

1. **Supabase** — DB, auth, Google broker, storage, realtime, RLS, cron.
2. **OpenStreetMap / Nominatim** — tiles + geocoding (no key, no bill).
3. **Vercel** — hosting.
4. **Resend** — optional transactional email.
5. **Google Cloud** — OAuth client (free).

Nothing else. No analytics platform (Poster's analytics come from its own
`poster_interactions` table), no payment provider, no third-party chat service.
