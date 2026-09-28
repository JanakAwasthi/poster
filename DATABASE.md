# Poster — Database

Postgres (Supabase). UUID primary keys everywhere, FKs with explicit delete behaviour,
`created_at`/`updated_at` maintained by trigger, migrations under `supabase/migrations/`.

Conventions
- `gen_random_uuid()` PKs (pgcrypto).
- `deleted_at` (soft delete) for user-authored content; hard delete only for the owner's own
  rows where a cascade is safe.
- Counters (`like_count` …) are denormalised but **only** mutated by triggers — never by
  client-side increments.
- All tables have RLS enabled (`0006_rls.sql`).

---

## 1. Identity

### `profiles`
| column | type | notes |
| --- | --- | --- |
| id | uuid PK → auth.users | cascade delete |
| username | citext unique | 3–30, `^[a-z0-9_]+$` |
| full_name | text | |
| avatar_url | text | storage path |
| bio | text | ≤ 300 |
| phone | text | optional, E.164-ish |
| city, municipality, area | text | coarse location only — never lat/lng |
| role | enum `user` \| `moderator` \| `admin` | default `user` |
| is_verified | bool | staff-granted trust |
| post_count, follower_count, following_count | int | trigger-maintained |
| created_at, updated_at | timestamptz | |

### `user_preferences`
`user_id PK → profiles`, `theme` (`light|dark|system`), `city`, `municipality`, `area`,
`notification_prefs jsonb`, `feed_prefs jsonb`, `show_phone bool`, `allow_messages_from enum('everyone|following|nobody')`,
`created_at, updated_at`.

### `user_blocks`
`blocker_id`, `blocked_id`, `created_at`, PK(`blocker_id`,`blocked_id`), CHECK not self.

### `recent_searches`
`user_id`, `query`, `created_at`, PK(`user_id`,`query`).

### `user_badges`
`id PK`, `user_id`, `badge_key` (`first_poster|community_helper|eco_hero|trusted_poster|popular_poster|local_contributor|active_contributor`),
`awarded_at`, `reason`, unique(`user_id`,`badge_key`).
Assigned only by SQL (`job_badges()` / triggers) — never by the client.

---

## 2. Poster Mode

### `poster_applications`
`id PK`, `user_id`, `full_name`, `phone`, `photo_path`, `city`, `municipality`,
`organization`, `occupation`, `reason`, `public_info`,
`status enum('pending','approved','rejected','suspended')`,
`review_note`, `reviewed_by`, `reviewed_at`, `created_at, updated_at`.
Index on `(status, created_at desc)` for the admin queue.

### `poster_profiles`
The **public** contributor profile. `user_id PK` (1:1 with `profiles`),
`display_name`, `photo_path`, `city`, `municipality`, `organization`, `occupation`,
`verified bool`, `trust_score numeric`, `poster_count`, `joined_at`.
Row exists only while the user is an approved contributor.

---

## 3. Posters

### `categories`
`id PK`, `slug unique`, `name`, `name_ne`, `icon`, `color`, `sort_order`,
`is_system bool`, `created_at`. 23 system rows seeded (Jobs, Rooms & Flats, Property,
Education, Tuition, Events, Business, Services, Buy & Sell, Lost & Found, Community,
Announcements, Emergency, Offers, Vehicles, Food, Sports, Technology, Travel, Opportunities,
Government/Local Notices, Organizations, Other). Custom categories = `is_system = false`,
owned by a contributor.

### `posters`
| column | notes |
| --- | --- |
| id | uuid PK |
| creator_id | → profiles, ON DELETE RESTRICT (keep notices) |
| title | 5–120 |
| description | ≤ 4000 |
| category_id | → categories, RESTRICT |
| custom_category | free text when "Other"/custom |
| tags | text[] , max 8 |
| image_path | storage path in `posters` bucket |
| image_width, image_height | for aspect ratio / CLS |
| **lat, lng** | **public (redacted) coordinates** |
| location_label | human address |
| location_privacy | enum `exact` \| `approximate` \| `area` |
| city, municipality, area | coarse, indexed |
| contact_phone, contact_whatsapp, contact_url | nullable |
| visibility | enum `public` \| `unlisted` |
| status | enum `draft` \| `active` \| `hidden` \| `removed` \| `archived` \| `expired` |
| expires_at | timestamptz |
| published_at | |
| view_count, like_count, comment_count, save_count, share_count, call_count, whatsapp_count, message_count | trigger-maintained |
| created_at, updated_at | |

Indexes: `(status, created_at desc)`, `(category_id, status, created_at desc)`,
`(city, status)`, GIN on `tags`, GIST on `ll_to_earth(lat,lng)` for proximity,
`(creator_id, status)`, trigram GIN on `title` for search.

### `poster_locations` — **exact coordinates, never exposed publicly**
`poster_id PK → posters cascade`, `exact_lat`, `exact_lng`, `created_at, updated_at`.
RLS: owner or staff **only**. The `posters` BEFORE trigger writes here and redacts
`posters.lat/lng`.

### `poster_likes` — PK(`poster_id`,`user_id`)
### `saved_posters` — PK(`poster_id`,`user_id`)
### `poster_views` — `id`, `poster_id`, `viewer_id` (nullable), `viewer_hash`, `day`,
unique(`poster_id`,`viewer_hash`,`day`) so repeat views don't inflate counts.
### `poster_interactions` — analytics fact table:
`id`, `poster_id`, `user_id` (nullable), `kind enum('view','like','unlike','save','unsave',
'comment','share','call','whatsapp','message','map_open','contact_reveal')`, `meta jsonb`,
`created_at`. Indexed by `(poster_id, kind, created_at)` — Creator Studio reads **only**
from here + the counters, so every number is real.

### `follows` — PK(`follower_id`,`followee_id`)

---

## 4. Comments

`comments`: `id`, `poster_id`, `user_id`, `parent_id` → comments (RESTRICT), `body` ≤ 1200,
`like_count`, `reply_count`, `edited_at`, `deleted_at` (soft), `created_at, updated_at`.
Index `(poster_id, created_at)` and `(parent_id, created_at)`.
Nesting depth enforced ≤ 2 (replies to a reply are re-parented to the top comment).

`comment_likes` — PK(`comment_id`,`user_id`).

---

## 5. Messaging

`conversations`: `id`, `subject_poster_id` (nullable → posters SET NULL),
`created_by`, `last_message_at`, `created_at`.
Unique partial index so "message about poster X between A and B" is not duplicated.

`conversation_participants`: PK(`conversation_id`,`user_id`),
`last_read_at`, `unread_count`, `joined_at`, `muted bool`.
Enforces ≥ 2 participants and ≤ 2 for 1:1 (CHECK via trigger).

`messages`: `id`, `conversation_id`, `sender_id`, `body` ≤ 2000, `kind enum('text','system')`,
`created_at`, `edited_at`, `deleted_at`.
RLS: readable/writable only if the sender is in `conversation_participants`.
Typing + presence use Realtime **presence** channels (no table).

---

## 6. Notifications

`notifications`: `id`, `user_id` (recipient), `actor_id` (nullable), `type enum`,
`entity_type`, `entity_id`, `data jsonb`, `read_at`, `created_at`.
Index (`user_id`, `read_at`, `created_at desc`).
Types: `like|comment|reply|save|follow|message|poster_approved|poster_rejected|
poster_suspended|moderation_hidden|moderation_restored|expiring_soon|expired|badge_awarded|report_resolved`.

---

## 7. Reporting & moderation

`reports`: `id`, `reporter_id`, `target_type enum('poster','comment','user')`, `target_id`,
`reason enum` (scam, fraud, fake_information, spam, harassment, illegal_activity,
misleading, duplicate, inappropriate, wrong_category, other), `details` ≤ 1000,
`evidence_path`, `weight numeric` (computed), `status enum('open','reviewing','actioned','dismissed')`,
`resolution_note`, `reviewed_by`, `reviewed_at`, `created_at`.
**UNIQUE(`reporter_id`,`target_type`,`target_id`)** → duplicate abuse impossible.
`CHECK (reporter_id <> target_id)` for `user` targets.

`report_throttle`: `user_id`, `window_start`, `count` — enforces per-hour limits.

`moderation_actions`: `id`, `moderator_id`, `action`, `target_type`, `target_id`,
`reason`, `metadata jsonb`, `created_at`. Append-only (no UPDATE/DELETE policy).

---

## 8. Counters & integrity — triggers

| Trigger | Effect |
| --- | --- |
| `trg_posters_redact_location` BEFORE INSERT/UPDATE | exact coords → `poster_locations`, redacted coords → `posters.lat/lng` |
| `trg_*_counts` AFTER INSERT/DELETE on likes/saves/comments/views | maintain counters atomically |
| `trg_touch_updated_at` | `updated_at = now()` |
| `trg_profile_from_auth` AFTER INSERT on auth.users | create `profiles` + `user_preferences` |
| `trg_promote_application` AFTER UPDATE on poster_applications | approved → `poster_profiles`, rejected → revoke |
| `trg_notify` AFTER INSERT on likes/comments/messages/applications | insert `notifications`, respecting prefs |
| `trg_comment_reparent` BEFORE INSERT | depth > 2 → attach to root |
| `trg_report_weight` BEFORE INSERT on reports | compute weight + throttle check |
| `trg_publish_guard` BEFORE INSERT on posters | reject unless `poster_profiles.status='approved'` |

---

## 9. Key functions

- `current_role()` → `text` (SECURITY DEFINER, reads `profiles.role`)
- `is_contributor(uid)` → bool
- `is_staff(uid)` → bool
- `redact_location(lat, lng, privacy, poster_id)` → `(lat, lng)`
- `nearby_posters(lat, lng, radius_m, limit_n)` → setof posters (privacy-safe)
- `search_posters(q, ...)` → setof posters using trigram
- `trending_score(p)` → numeric
- `job_archive_expired_posters()`, `job_badges()`, `job_prune_notifications()`

---

## 10. Migrations

Run in order in the SQL Editor (or `supabase db push` if you adopt the CLI):

1. `0001_core.sql` — extensions, enums, profiles, preferences, blocks, badges, applications,
   poster_profiles, categories
2. `0002_posters.sql` — posters, poster_locations, likes, saves, views, interactions, follows
3. `0003_social.sql` — comments, comment_likes, conversations, participants, messages
4. `0004_notifications_moderation.sql` — notifications, reports, throttle, moderation_actions
5. `0005_functions_triggers.sql` — all functions, triggers, pg_cron jobs
6. `0006_rls.sql` — enable RLS + every policy

Rollback strategy: each migration is additive and idempotent where possible; destructive
changes are wrapped in `IF EXISTS` guards. There is no automatic down-migration in
production — take a Supabase backup before large changes.
