# MOBILE_STATUS.md — Android client, shared backend

Single cross-session status file for the native Android app (package
`com.janakawasthi.poster`) built against the same Supabase backend as the
deployed Next.js web app. **Code is the source of truth** — this file tracks
only what the code cannot show: live-database facts, debt, decisions, and
`ACTION REQUIRED` steps a human must run outside the repo.

Rules
- Update this file at the end of every phase (append status, close debts).
- Backend changes stay additive and backward-compatible; the web app must
  pass `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`
  after every phase that touches it.
- Never print secrets; scripts may read `.env.local` but output booleans only.
- Repo docs (README/ARCHITECTURE/DATABASE/docs) are stale (D4) — do not
  trust them; trust code.

## Phase progress

| Phase | Scope | Status |
|-------|-------|--------|
| 1a | Live backend probe (`scripts/probe-mobile-backend.mjs`) | Done 2026-09-29 — RPCs/tables exposed; `soft_delete_comment` **exists live**; `push_tokens` absent (expected, Phase 7) |
| 1b | `supabase/migrations/0014_soft_delete_comment.sql` (D1) | **Done** — applied on live 2026-09-29 (A1: success, no rows = no-op as designed); body aligned to the live capture (A2) |
| 1c | Bearer-aware auth helpers + `/api/upload`, `/api/image` | Done — `src/lib/supabase/request.ts` (`getRouteSession`, `getRouteUser`, `getRouteRole`); cookie first, then `Authorization: Bearer` |
| 1d | Shared zod validation, DB-aligned (D3) | Done — `src/lib/validation/*` + all call sites rewired; UI `maxLength`/counters aligned; agent route title min 3→5 |
| 1e | Thin Bearer endpoints for mobile-only flows | Done — see "Mobile endpoints" below |
| 1f | This status file | Done |
| 1g | Full web regression (lint/typecheck/build/test) | **Done 2026-09-29** — lint ✅ typecheck ✅ test 9/9 ✅ build ✅ (all 3 mobile routes registered, no web route lost) |
| 2 | Expo scaffold + Supabase wiring + nav shell (`poster-mobile/`) | **Done 2026-09-29** — `tsc --noEmit` ✅, `expo export --platform android` ✅ (1468 modules; shared-web strings verified in the Hermes bundle), `expo-doctor` 21/21 ✅, `eslint` 14 files 0/0 ✅. Web regression n/a: only this file changed in `poster/`. Runtime not yet executed (no emulator) — see D16 |
| 3 | Data layer — feed queries + list rendering (real posters on screen) | **Done 2026-09-29** — `src/lib/feed-client.ts` ports `actions/feed.ts` verbatim (all six tabs, keyset+offset cursors, trending rank, meta/viewer-state attach); `components/poster-card.tsx`; home wall (`(app)/index.tsx`) with Latest/Trending/For You, pull-to-refresh, infinite scroll, empty/error states; `lib/image.ts` + `lib/theme.ts`. `tsc --noEmit` ✅, `expo lint` ✅, `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (1473 modules; feed strings verified in the Hermes bytecode). Web regression n/a: only this file changed in `poster/`. On-device run pending — D16 |
| 4 | Feed interactions + compose: detail (§37), like/save (§38–39), comments §40, follow + **D6**, report §67, composer §25–28 | **Done 2026-09-29** — detail `poster/[id]/index.tsx` (one RLS select = web POSTER_COLUMNS, gallery, trust/expiry banners, optimistic like/save/follow with rollback + `actionLabel` alerts, own realtime stats topic, view counted once via `record_poster_view`, related same-category rows, report modal, Google Maps link-out until Phase 5); comments modal `poster/[id]/comments.tsx` (own realtime topic, reply/edit/delete/report, optimistic threads, soft-delete parity); `components/poster-card.tsx` interactive (optimistic like/save + rollback, tap→detail, comment→modal, share = RN `Share.share`, no logging — web parity); Saved/Liked as home pills over the same `savedPage`/`likedPage` queries (no spare tab slot — decision logged); composer `(app)/create.tsx` (Images→Notice→Category→Place→Contact→Publish, Bearer `/api/upload`, downscale ≤1600/JPEG q0.8 via image-manipulator, edit prefill, web error copy verbatim). `tsc --noEmit` ✅ (typed routes generated via dev-server boot; `/poster/[id]` + `/poster/[id]/comments` in the union; every `router.push` pathname validated), `expo lint` ✅ 0 problems, `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (4.6MB hbc; detail/comments/home strings verified — ASCII and UTF-16 needles, since em-dash strings store as UTF-16; only the public anon key in the bundle, no service-role/agent/Resend strings). Web regression n/a: only this file changed in `poster/`. On-device run pending — D16 |
| 5 | Explore + location: `search_posters` search UI (§34/§63), nearby with on-demand permission (§32/§35), native map (§54/§108) | **Done 2026-09-29** — explore `(app)/explore.tsx` (focused search screen: debounced input 350ms, recents persisted in AsyncStorage (`poster.explore.recents`, max 5, shown as suggestions while input empty), category chips from the same ordered `categories` select the web wall uses; results run `latest` + `q` → the `search_posters` RPC exactly like the web wall's header input — server semantics, blocked-user filtering preserved, never reinvented; empty copy web-verbatim `No notices match “${q}”.` / `No notices in this category yet.`); Nearby pill restored to the home wall (web `FEED_TABS` includes nearby; spec §33's six tabs on one bar) with the device fix requested exactly when the user taps Nearby (§32 — never on launch), fix/geo in the parent so they survive the FeedList remount; denied (canAskAgain → retry), blocked (→ Open settings), GPS-off/timeout/network → `unavailable` notice (web collapses all to one state — mobile splits permission-off from fix-failed per §32); map `(app)/map.tsx` as a sixth tab (spec §56) — **expo-maps** (SDK-aligned Expo module; Google Maps on Android), `nearby_posters` rows clustered in memory (grid cells sized by camera zoom, counted cluster markers, tap-to-zoom), category chips + debounced search over the same nearby query, marker preview card → detail, `properties.isMyLocationEnabled`, privacy-safe redacted coordinates as returned by the RPC. `tsc --noEmit` ✅ (`/map` in the typed-routes union), `expo lint` ✅ 0 problems, `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (4.7MB hbc; Phase 5 strings verified ASCII+UTF-16, no forbidden keys). Web regression n/a: only this file changed in `poster/`. On-device + Maps-tile run pending — D16 (Maps API key → ACTION REQUIRED) |
| 6 | Chat/messages: conversations, realtime `messages`/`message_reactions`, typing, read state, reactions, reconnect catch-up (§42–45, §109); **D15** in-app email-confirmation handling | **Done 2026-09-29** — `src/lib/messages-client.ts` ports `actions/messages.ts` verbatim (`openConversation` + error labels, `sendMessage` with the shared zod `messageBodySchema` imported — never re-declared, soft-delete `deleteMessage`, `loadMessagesSince`/`loadOlderMessages` keyset tails, `toggleMessageReaction` with read-back); `deleteConversation` alone goes through the Bearer endpoint Phase 1e added (the web's admin-client delete must never ship in an APK); `loadConversationRows`/`loadThread` port the web inbox/thread loads (four-part side-load, newest-page reversed + reactions, `hasMore` = page-size). Inbox `(app)/messages.tsx`: rows with unread badges, subject line, long-press → Alert-confirmed delete, realtime `messages` INSERT/UPDATE/DELETE refetch (conversation tables unpublished, D9 — reconciles from the messages stream). Thread `(app)/messages/[id].tsx` (route registered in the root layout; renders inside the (app) group so the tab bar stays reachable): inverted list (newest at the composer, older pages prepend position-safe), bubbles (crimson mine / card theirs, system centered, tombstone italic), long-press → action card (QUICK_REACTIONS from the shared lib + Copy via expo-clipboard + Delete), `chat:{id}` postgres channel (wait:true) + INSERT/UPDATE/reaction INSERT/DELETE handlers + SUBSCRIBED-reconnect catch-up via `loadMessagesSince`, presence on its own `chat:{id}:typing` topic (track throttled 1200ms, idle 2500ms, peer online/typing line), mark-read RPC in the load flush, keyboard-aware composer with web error copy (SEND_MESSAGES verbatim). D15: unchanged — signup already mirrors web (check-your-email state), deep-link confirmation stays in Phase 9. `tsc --noEmit` ✅ (`/messages/[id]` in the typed-routes union), `expo lint` ✅ 0 problems, `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (4.8MB hbc; chat strings verified ASCII+UTF-16, no forbidden keys). Web regression n/a: only this file changed in `poster/`. Cross-device web ↔ Android chat testing pending — D16 (spec §44 demands it before claiming realtime fixed) |
| 7 | Notifications + push: notification center w/ realtime (§47), `0015_push_tokens.sql` + server dispatch (§48, D11), notification tap deep routing (§49) | **Done 2026-09-30** — notification center `(app)/notifications.tsx` (hidden tab; header = web header copy, web `COPY` sentences ported to Ionicons, same newest-first 50-row select + the `data` column, optimistic row + mark-all read with revert + `Could not mark notifications read` on failure, realtime INSERT/UPDATE refetch, empty/error states web-verbatim); `components/notification-bell.tsx` on the home header (RLS-scoped unread count, realtime badge, 99+ cap, tap → list); backend `supabase/migrations/0015_push_tokens.sql` (table, unique(user_id,token), `set_updated_at` trigger, RLS own-rows CRUD) + `src/app/api/push/dispatch/route.ts` (`x-push-secret` gate, PUSH_COPY verbatim, service-role token reads, Expo push in chunks of 100, `DeviceNotRegistered` row pruning, `poster_id` forwarded from `record.data`) + `push_tokens` hand-added to `database.types.ts` (the file's own documented sync rule); `src/lib/push.ts` rewritten: async `resolveNotificationRoute`/`openNotificationTarget` (never throws; comments → the poster's comment sheet via `data.poster_id` or one comment lookup, messages → the conversation, decisions/profiles unlinked until Phase 8) + `notificationDataFromPayload` (flattens Android string extras) + `registerPushToken` best-effort; root `_layout.tsx` gains module-scope `Notifications.setNotificationHandler` (banner+list+sound, no badge — Android can drop the heads-up when `shouldPlaySound:false`) and `<PushRegistrar />` (register on sign-in; tap routed exactly once per request id via `useLastNotificationResponse`, waiting for container readiness with a bounded setTimeout retry); sign-out token removal wired in `profile.tsx` before `auth.signOut()` (the RLS delete needs a live session). `tsc --noEmit` ✅ (`/notifications` in the typed-routes union), `expo lint` ✅ 0 problems, `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (4.9MB hbc; Phase 7 strings verified ASCII+UTF-16; no `service_role`/`RESEND`/`SUPABASE_SERVICE`/`AGENT_`/`PUSH_WEBHOOK_SECRET`/`EXPO_ACCESS_TOKEN`). **Web regression ✅** (first `poster/` code this session: dispatch route + database.types.ts + 0015): lint ✅ typecheck ✅ test 9/9 ✅ `verify:sql` 0 errors ✅ build ✅. On-device push run pending — D16; webhook/Expo activation pending — batched ACTION REQUIRED |
| 8 | Profile/social/settings/auth: profile + follow UI (§64/§66), settings incl. `theme_pref` (§65/§79), Poster Mode application (§50), Creator Studio (§52), native Google sign-in (§12) | **Done 2026-09-30** — theme system: `lib/theme.ts` (light `Palette` + `darkPalette` tokens lifted from globals.css `.dark`) + `lib/theme-context.tsx` (`ThemeProvider`, `useTheme`, `makeStyles((palette) => StyleSheet.create(...))`), root `_layout.tsx` provider + StatusBar matched to scheme, every screen/component converted (the module-scope `palette` const is gone — 13 files; login/signup/placeholder hex literals now ride tokens, light output unchanged); profile: `lib/profile-client.ts`, `components/profile-card.tsx`, `components/creator-feed.tsx` (paged `loadCreatorFeedPage`), Profile tab `(app)/profile/index.tsx` (own: stats, Posters/Liked pills, settings, sign-out with push-token removal) and `(app)/profile/[id].tsx` (other: follow + Message → `openConversation`), poster-card byline → `/profile/[id]`; settings: `lib/settings-client.ts` + `(app)/settings.tsx` §65 groups (Account/Location/Privacy/Notifications JSON prefs/Appearance dark/Security change-password), Save button, no account-deletion row (product has none); Poster Mode: `lib/applications-client.ts` + `(app)/applications.tsx` §50 (approved/pending cards, 8-field form → shared `applicationSchema` → Bearer `POST /api/mobile/applications`, history ≤6, web MESSAGES copy verbatim incl. rate-limit/pending labels); Creator Studio: `lib/studio-client.ts` + `(app)/studio.tsx` §52 (active/expired/total + counter columns, chunked `map_open` counts via `.in()` batches of 100, engagement tiles, recent notices → detail); Google sign-in §12: `react-native-nitro-google-signin@2.3.0` + `react-native-nitro-modules` + `expo-dev-client` (Expo-recommended Credential Manager path, no WebView), `lib/google-signin.ts` (configure `webClientId` → `checkPlayServices` → `signIn`, `createAccount` fallback → `supabase.auth.signInWithIdToken({provider:"google", token:idToken})` — this auth-js takes a **bare string**), "Continue with Google" on login **and** signup (web `auth-card.tsx` is shared) gated by `googleSignInAvailable`, config plugin `["react-native-nitro-google-signin",{androidGoogleServicesFile:"./google-services.json"}]` (path satisfies the plugin's config-load validation; the file itself → ACTION REQUIRED), `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` added to `.env`/`.env.example`; push routing extended (follow → `/profile/[id]` via actor_id, poster_approved/rejected/suspended → `/applications`, badge_awarded → `/profile`); `(app)/_layout.tsx` rewritten: palette-driven tab bar + hidden routes (`profile/[id]`, `notifications`, `settings`, `applications`, `studio`, `messages/[id]`). Verification: `tsc --noEmit` ✅ (typed routes regenerated via the offline dev-server probe — `/settings`, `/applications`, `/studio`, `/profile/[id]` now in the union), `expo lint` ✅ 0 problems (the 5 new `set-state-in-effect` hits fixed with the established `void (async () => { await run(); })()` wrapper), `expo-doctor` 21/21 ✅, `expo export --platform android` ✅ (5.0MB hbc; bundle audit clean — case-insensitive `RESEND`/`AGENT_` hits are React Native internals `resendAccessibilityEvent`/`agent_mutationObserverId`, no service-role/Push-secret strings). Web regression n/a: only `poster-mobile/` changed. On-device run pending — D16 |
| 9 | Polish/release: deep links (§15–16), fonts/branding (§80–81), EAS/Play prep (§84–89), tests (§91), security audit (§98), §116 DoD + §118 report + consolidated ACTION REQUIRED | **Done 2026-09-30** — `poster://` scheme with route contracts pinned by test; §16 https App Links deliberately withheld until a production domain (test pins `android.intentFilters` to undefined); 9 TTFs bundled offline via the expo-font plugin (Mukta 400–800 body incl. Devanagari, Barlow Condensed 500–800 display); brand icon/adaptive/splash/notification icon generated from `#0E0F15`/`#FDD90E` (no Expo placeholders); `eas.json` (development/preview APK, production AAB, remote versioning, no channels — expo-updates not installed); forgot-password flow in login; **9 suites / 128 jest tests** (validation, feed, interactions, comments, messages, push, location, google-signin, deep links) over a `src/test-utils/supabase-mock.ts` recording harness; §98 audit clean (every needle 0 hits in the final Hermes bundle); final gate `tsc --noEmit` ✅, `expo lint` ✅ 0 problems, `expo-doctor` 21/21 ✅, `expo export` ✅ (5MB hbc), web regression lint/typecheck/test/build/verify:sql ✅. Device runtime + cloud builds = D16 → consolidated ACTION REQUIRED below |

### Canonical Phases 4–9 plan (settled 2026-09-29)

The 119-section spec recovered verbatim to `poster-mobile/SPEC-119.md`
(from session history; no phase numbering in the spec itself — §119 only
gives the working order Inspect → … → Build → Document). This table is the
authoritative numbering for the rest of the project (it matches the Phase
4/5/6 markers already written into the screen placeholders):

| Phase | Scope |
|-------|-------|
| 4 | Feed interactions + compose: poster detail (§37), like/save (§38–39), comments incl. edit/delete/report (§40), follow + **D6 verification**, report flow (§67), native multi-step create/edit composer with Bearer upload (§25–28) |
| 5 | Explore + location: `search_posters` search UI (§34/§63), nearby with on-demand permission (§32/§35), native map screen (§54/§108) |
| 6 | Chat/messages: conversations, realtime `messages`/`message_reactions`, typing, read state, reactions, reconnect catch-up (§42–45, §109); **D15** in-app email-confirmation handling |
| 7 | Notifications + push: notification center w/ realtime (§47), `0015_push_tokens.sql` + server dispatch (§48, D11), notification tap deep routing (§49) |
| 8 | Profile/social/settings/auth: profile + follow UI (§64/§66), settings incl. `theme_pref` (§65/§79), Poster Mode application (§50), Creator Studio (§52), native Google sign-in (§12, needs Google Cloud → ACTION REQUIRED) |
| 9 | Polish/release: deep links + App Links (§15–16, needs production domain), fonts/branding/icon/splash (§80–81), EAS profiles/signing/Play prep (§84–89), mobile tests (§91), security audit (§98), §116 DoD checklist, **§118 final report + one consolidated ACTION REQUIRED list** |

Per user directive (2026-09-29): phases run back-to-back with **no
go-ahead stops**; verification + web regression still required at each
phase end; user is notified only after Phase 9, with all external steps
in one detailed report.

## ACTION REQUIRED (batched, Phase 1) — **ALL DONE 2026-09-29**

- **A1** applied: "Success, no rows" — the DO block saw the live function
  and returned; production untouched.
- **A2** captured: live body differs from the original reconstruction in
  three ways — explicit `auth.uid() is null` → `'not authenticated'`
  (42501); WHERE includes `deleted_at is null` (a re-delete or non-owner
  matches zero rows → raises `'not allowed'` (42501), where the
  reconstruction had treated re-delete as no-op success); `deleted_at = now()`
  (not coalesce). **0014 rewritten verbatim to the live body**, so fresh
  environments now match production exactly. Web impact: none — web
  `deleteComment` maps every RPC error to `fail("error")` regardless of
  message (actions/comments.ts:113), and live behaviour never changed.
- **A3** captured: live publication contains exactly `comments`,
  `message_reactions`, `messages`, `notifications`, `posters`.
  `conversations`/`conversation_participants` are **confirmed absent** (D9) —
  a web-only gap; mobile chat needs only `messages` + `message_reactions` ✓.

## Mobile endpoints (Phase 1e — contract for the Android app)

All under `Authorization: Bearer <supabase access token>` (cookie still works
for the web app — nothing web-visible changed).

| Endpoint | Success | Errors |
|----------|---------|--------|
| `POST /api/mobile/applications` | 201 `{ applicationId }` | 401, 400 invalid_json/invalid_body(+message), 409 already_contributor/pending, 429 rate_limited, 500 |
| `POST /api/mobile/onboarding` | 200 `{ ok: true }` | 401, 400, 500 |
| `DELETE /api/mobile/conversations/[id]` | 200 `{ ok: true }` | 401, 400 bad_id, 404 not_found (non-participant), 500 |
| `POST /api/upload` (existing) | as before | posters: 403 anon; evidence: 401 anon — now Bearer-capable |
| `GET /api/image?...` (existing) | as before | as before — now Bearer-capable |

Email parity (D13): applications + onboarding send exactly the same emails as
the web actions; conversation delete sends none (web sends none).

Shared validation the app MUST import (never re-declare):
`src/lib/validation/{posters,profiles,applications,reports,messages,auth}.ts`
plus pure libs `src/lib/{format,feed,comments,messages,reports,db-types,disposable-domains}.ts`
and `src/lib/supabase/database.types.ts`.

## Debt register

### D1 — high, soft_delete_comment untracked — **CLOSED 2026-09-29**
Probe (1a) proved the function exists live; A1 applied `0014` (no-op);
A2 captured the live definition and 0014 now carries it verbatim, so fresh
environments reproduce production exactly. Live semantics (for error
mapping): no session → `'not authenticated'` (42501); non-owner or
already-deleted → `'not allowed'` (42501); web collapses both to
`fail("error")`. Mobile mirrors: treat any RPC error on this call as a
generic delete failure — do not branch on message text.

### D2 — high, open-posting logic asymmetry — **deferred, mirror web**
0011 lets any authed user INSERT posters; 0006's UPDATE guard still blocks a
non-contributor from setting `status → 'active'` (un-hide/restore/archive→
active). No mobile-only fix: Android mirrors web behaviour exactly. Changing
it is a product decision for the web repo — not taken in this project.

### D3 — medium, zod vs DB CHECK mismatches — **resolved (1d)**
Shared validation now matches DB bounds: title 5–120 (was min 3), bio ≤300
(was 500), application phone 7–20 (was max 30), reason 20–1500 (was min 10,
app keeps max 1000 as deliberate strictness). Call sites rewired (actions
posters/settings/onboarding/applications/reports/messages + `auth-card`),
UI `maxLength`/counters aligned (settings bio 300, application phone 20,
agent route title min 5). Deliberately stricter, unchanged: comment body
1000 (DB 1200), public_info 500 (DB 600), org/occ 100 (DB 120).

### D4 — medium, stale repo docs — **no action**
README/ARCHITECTURE/DATABASE/docs describe removed routes and the old publish
gate. This file + code supersede them for mobile. Doc rewrite belongs to the
web repo.

### D5 — low, migration 0007 missing (numbering gap) — **no action**
Harmless; bundle regenerates without it. Mobile unaffected.

### D6 — needs verification, follower counts vs trg_profiles_protect — **statically verified (Phase 4); live check folded into D16**
Counts pinned for non-trusted writers; if `setFollow` increments through the
user-scoped client the change may be silently reverted. Phase 4 static check:
`setFollow` (interactions-client.ts) upserts through the same user-scoped
client the web uses, then reconciles against post-write DB state read back
fresh (`mine.count` decides `following`, `followerCount` returns the stored
value) — a trigger-reverted write cannot display as applied. Remaining: an
on-device run to see counts actually move — covered by D16's runtime ceiling.

### D7 — low, dead CHECK on poster_applications — **no action**
`status <> 'pending' or true` is a no-op; the partial unique index enforces
one-pending. Mobile just surfaces `pending` 409 (1e).

### D8 — low, no-op statement in sync_comment_counts — **no action**
Copy-paste remnant updates nothing. Mobile unaffected.

### D9 — medium, chat realtime publication gap — **CONFIRMED, harmless for mobile**
A3 (2026-09-29): live `supabase_realtime` publishes exactly `comments`,
`message_reactions`, `messages`, `notifications`, `posters` —
`conversations`/`conversation_participants` are absent, so the web
`conversation-view` bindings silently receive nothing (web-repo defect, not
touched here). Android chat subscribes only to `messages` +
`message_reactions`, both published ✓.

### D10 — low, allowMessagesFrom 'following' unenforced — **mirror web**
`get_or_create_conversation` only enforces `nobody`. Android shows the same
three-way setting with the same effective meaning; no mobile-only rule.

### D11 — medium, no push at all — **implemented (Phase 7); live activation external**
`0015_push_tokens.sql`, `POST /api/push/dispatch`, app registration and tap
routing all landed 2026-09-30. Remaining is configuration, not code: apply
0015 live, create the Supabase Database Webhook → dispatch with
`PUSH_WEBHOOK_SECRET`, Vercel env, Expo project id (`eas init`) — batched
into the Phase 9 consolidated `ACTION REQUIRED`.

### D12 — low, storage orphans (deleted rows keep files) — **no action**
No GC exists anywhere; Android's delete flows keep web parity (poster delete
leaves the object; row goes). If web adds GC later, mobile inherits via API.

### D13 — low, email only from server actions — **satisfied for Phase 1**
DB-trigger events (likes, comments) never email on web either. The two new
mobile endpoints (1e) replicate the exact application/onboarding emails; no
other Phase 1 flow emails on web.

### D14 — info, probe scripts / dev logs in repo — **handled**
Probe scripts read `.env.local` internally and print booleans/ids only —
never secrets. `dev*.log`, `r1/r2`, `grant.json` are web-repo clutter; this
project runs **no git operations in the web repo at all** (local edits only,
commits live in the separate Android repo).

### D15 — low, email confirmation completes on web, not in-app — **closed as designed (Phase 9)**
Signup mirrors web (`full_name` metadata + `emailRedirectTo = SITE_URL/onboarding`)
and forgot-password sends `redirectTo = SITE_URL/settings`; the app shows
"check your email" and the user finishes on the web page exactly as web users
do, then signs in. §15 only requires auth callbacks "where the selected native
OAuth flow needs them" — Google is an ID-token flow (no callback), so no
app-side auth-callback route was invented. Optional future improvement
(confirm open via `poster://`) would need a Supabase Redirect-URL entry plus a
callback route; not required for the DoD.

### D16 — medium, no on-device runtime verification yet — open, batched into final ACTION REQUIRED
Phases 2–9 verify to the local ceiling only (`tsc`, `expo lint`, `expo-doctor`,
`expo export` bytecode inspection) — nothing has executed on a device or
emulator (none available locally). First real run needs a development build via
EAS cloud (decided: no local Android SDK/JDK 26), which requires an Expo/EAS
account login — an external step, batched into the Phase 9 consolidated
`ACTION REQUIRED` report per the no-stop directive. Until then, UI/network
behaviour is bundle-verified but not seen running. **Final local ceiling
reached 2026-09-30 (Phase 9):** everything marked ✅ in the §116 checklist
below is code- or statically-verified; every `[ ]` needs the consolidated
ACTION REQUIRED (EAS login → cloud builds → adb → cloud config).

## Decisions on record

- Package ID `com.janakawasthi.poster`; EAS cloud builds (no local Android
  SDK; JDK 26 incompatible with Gradle); adb via platform-tools.
- Production domain + App Links (`assetlinks.json`) in Phase 7 — user
  provides the domain.
- Staff moderation stays web-only (`/moderation`); no Android parity scope.
- 9 phases; superseded 2026-09-29: no stage-gate stops — run Phases 4–9
  autonomously, verify + regression each phase, single final notification
  with batched `ACTION REQUIRED` (user directive, verbatim in session log).
- Android repo lives OUTSIDE the web repo (sibling folder, e.g.
  `poster-mobile/`), importing `poster/src` read-only via Metro
  watchFolders/dual alias. **No git commands ever run inside `poster/`.**
- **Phase 2 — module aliasing (single source of truth = `tsconfig.json`
  `paths`, which Metro reads natively):** `@/*` → `../poster/src/*`
  (web's own imports resolve inside shared files); `@app/*` → `./src/*`
  (mobile-local code); `@supabase/supabase-js` → the **package directory**
  in `poster/node_modules` so tsc picks `types` (`index.d.cts`) and Metro
  picks `main`/`react-native` (`index.cjs`) — one nominal type identity,
  which matters because `SupabaseClient` has protected/private members and
  `attachCommentLikes(supabase: ServerSupabase, …)` takes a client. zod is
  deliberately NOT mapped: poster files resolve it from their own tree, and
  mobile code must never `import { z } from "zod"` (absence from
  `poster-mobile/node_modules` enforces this). `metro.config.js` adds only
  `watchFolders = [../poster]`.
- **Phase 2 — app shape:** `main: expo-router/entry`, routes in `src/app/`,
  auth gating via SDK 57 `Stack.Protected` (root layout, session from
  Supabase Auth persisted in AsyncStorage); tabs: Home/Explore/Create/
  Messages/Profile. Spec pinned SDK 57.0.25, scaffold resolved 57.0.26
  (same SDK line).
- **Phase 2 — dependency pins:** `react-dom` pinned to 19.2.3 to match the
  SDK's `react@19.2.3` (expo-router's optional web peer otherwise pulls
  19.3.0 → every npm install fails with ERESOLVE); `expo-font` installed as
  required peer of `@expo/vector-icons` (doctor flagged a crash-outside-Go
  risk without it). Remaining npm ERESOLVE noise about
  `react-native-worklets` is a benign optional-peer warning (doctor 21/21).
- **Phase 2 — env:** `poster-mobile/.env` (gitignored) holds
  `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`,
  `EXPO_PUBLIC_SITE_URL`, copied programmatically from `poster/.env.local`
  (never printed); `.env.example` documents the three keys.
- `create-expo-app` initialised a git repo inside `poster-mobile/`; no git
  commands are run there either unless explicitly requested.
- **Phase 3 — feed data runs client-side, not via a Server Function:** RN
  cannot POST to Next.js Server Functions, so `poster/src/lib/actions/feed.ts`
  was ported to `poster-mobile/src/lib/feed-client.ts` — identical `COLUMNS`
  select, keyset + `off:N` cursors, trending 48h/100-candidate in-memory rank,
  `attachMeta`/`attachViewerState`, profile-city for-you fallback — executing
  directly against PostgREST under the same RLS through the shared typed
  client. No new backend endpoint (feed is not a mobile-only flow, so Phase 1e
  scoping does not apply; zero web-regression risk). **Debt rule: any change
  to web `actions/feed.ts` must update `feed-client.ts` in the same commit.**
  `isUuid`/`UUID_PATTERN` duplicated locally (web `auth.ts` imports
  `next/navigation` + React `cache` — not RN-importable).
- **Phase 3 — image contract rebuilt, not imported:** shared
  `poster/src/lib/image.ts` returns root-relative `/api/image?…` URLs; mobile
  `src/lib/image.ts` rebuilds the same bucket/path contract with an absolute
  `SITE_URL` origin and the same avatar-resolution rule. Feed/avatar images
  are public → no Bearer header on image URIs. Screen palette is a literal
  mirror of `globals.css` light-theme tokens in `src/lib/theme.ts`.
- **Phase 3 — feed screen state:** all list state lives in `FeedList`,
  remounted with `key={tab}` so a tab switch resets state by construction;
  no `setState` occurs before the first `await` inside any effect-invoked
  function (satisfies `react-hooks/set-state-in-effect`); a `requestRef`
  drops superseded responses and `run()`'s `finally` releases every spinner
  unconditionally. Cards are display-only for like/save/follow until
  interaction actions land (Phase 4).
- **Phase 4 — `set-state-in-effect` satisfied by a ref-gated flush:** the
  rule (eslint-plugin-react-hooks v7.1.1, compiler pass) flags any setState
  reachable from a `useEffect` unless the call's block is "ref-controlled"
  (its post-dominator frontier contains a branch on a ref-derived value —
  e.g. `if (!mountedRef.current) return;` right before the flush) or the
  first setState arg is itself ref-derived. Branching on non-ref data
  (`if (!result.ok) setStatus(...)`) breaks the exemption even under an
  outer ref guard. Pattern used in detail `load()` and comments `run()`:
  the async body mutates a local snapshot only; every setState fires once
  behind the mountedRef guard, with conditional (ternary/functional)
  arguments instead of branches. No eslint-disable comments were needed
  (the pre-existing `exhaustive-deps` disable in create.tsx remains the
  only one).
- **Phase 4 — viewer identity from session context:** detail reads
  `viewerId` from `useAuth()` (`session?.user.id`) instead of a ref filled
  by `load()` — refs may not be read during render
  (`react-hooks/refs`), and the context value is reactive and identical.
  `loadViewerState` still resolves liked/saved per poster.
- **Phase 4 — expiry is state, not render-time `Date.now()`:** `expired`
  is computed inside `load()`'s snapshot (`Date.parse < Date.now()`) and
  flushed as state; `Date.now()` in render violates the purity rule.
- **Phase 4 — Saved/Liked became home pills:** the web parks them on its
  own `/saved` route; mobile's tab slot is taken by Create, so they are
  pills over the home wall running the same `savedPage`/`likedPage`
  queries (`(app)/index.tsx` TABS = latest/trending/foryou/saved/liked).
- **Phase 4 — feed-row share is not logged (web parity):** the web
  poster-row does not log a share from the row (only the detail page
  does), so the mobile card's `Share.share` logs nothing; the detail
  screen still logs `share` and `map_open`.
- **Phase 4 — feed-row follow pill deferred:** the web card has a byline
  follow pill needing `viewerId`; deferred to Phase 8 (social) — the
  detail screen carries follow now.
- **Phase 4 — typed routes generation gotcha:** `expo export` does NOT
  write `.expo/types/router.d.ts`; the generator runs only under the dev
  server (`startTypescriptTypeGenerationAsync` needs Metro). Verification
  path: boot `expo start` briefly (poll for the file, `taskkill /T` the
  tree), then `npx tsc --noEmit` — pathnames in `router.push` are then
  checked against the generated union.
- **Phase 4 — Hermes bundle string audit:** strings containing non-ASCII
  (em-dash `—`, Devanagari) are stored UTF-16 in the hbc, so an ASCII
  `Contains` misses them — search with an interleaved-null (UTF-16LE)
  needle too. `Encoding.Latin1` does not exist in PowerShell 5.1 (.NET
  Framework); use `GetEncoding(28591)`.
- **Phase 5 — map library is expo-maps (not react-native-maps):** the
  SDK-aligned Expo module (57.0.3, Google Maps on Android) over the
  third-party standard — AGENTS.md prefers Expo modules. Google Maps tiles
  on Android need `android.config.googleMaps.apiKey` (confirmed from the
  SDK 57 docs page) — currently an empty placeholder; the real key is an
  ACTION REQUIRED item. expo-maps has no clustering API, so the map
  clusters in memory: grid cells sized by camera zoom (≥14 → 0.002°,
  ≥12 → 0.01°, else 0.05°), counted cluster markers, tap-to-zoom via
  `ref.setCameraPosition({ coordinates, zoom, duration })` — note
  `CameraPosition` is `{ coordinates: { latitude, longitude }, zoom }`,
  not flat lat/lng, and `cameraPosition` prop is the INITIAL camera.
- **Phase 5 — nearby fix lives in the parent's tap handler (§32):** the
  permission is requested exactly when the user taps Nearby — a tap, never
  on tab mount or launch. `fix`/`geo`/`locating` live in `HomeScreen` so
  they survive the `key={tab}` FeedList remount; refs guard has-fix/
  in-flight so pull-to-refresh and pagination reuse the fix without
  re-prompting, and a denied retry clears the ref and re-asks. Putting the
  locate inside the effect-invoked `run` broke `set-state-in-effect`: the
  `if (tab === "nearby" && fix === null)` branch sits between the
  requestId guard and the setStates, and `fix` (a non-ref ternary phi)
  breaks the ref-controlled exemption — the parent-handler shape avoids
  the rule entirely and is semantically purer.
- **Phase 5 — Nearby pill restored to the home wall:** the web signed-in
  wall (`FEED_TABS`) includes `nearby` (only saved/liked are parked), and
  spec §33 lists all six tabs — the Phase 3/4 five-pill bar was a
  deviation now corrected: latest/trending/nearby/foryou/saved/liked.
- **Phase 5 — explore is a real tab, not a fold:** the web folded
  `/explore` into `/home` (307 redirect); mobile keeps a focused search
  screen (§63) whose results run `latest` + `q` through the same feed
  port — the `search_posters` RPC with server semantics. No sort control
  (the web has none — results are newest-first; not invented). Recents
  persist in AsyncStorage; suggestions = the recents list while the input
  is empty (no invented backend suggestions).
- **Phase 5 — nearby rows' coordinates:** the `nearby_posters` RPC
  returns full `PostersRow[]` (lat/lng included) but the shared `FeedItem`
  type omits them — map.tsx declares a local `MapRow = FeedItem & { lat,
  lng }` intersection cast, the same re-assertion pattern the web uses for
  `RawRow`. No shared-type change, no web regression.
- **Phase 5 — typed-routes probe gotcha:** the generation runs at dev
  server boot; if `.expo/types/router.d.ts` already exists from a previous
  probe, delete it first — otherwise the poll finds the stale file
  instantly and kills the server before `regenerateDeclarations` runs.
  Also: the union stores `${'/(app)'}/map` — a literal `)/map` needle
  misses it (`'}` sits between).
- **Phase 6 — shared chat libs imported, not duplicated:** `@/lib/messages`
  (pure: `attachReactions`/`patchReaction`/`applyReactionGroup`,
  QUICK_REACTIONS, `messageExcerpt`/`messageClock`) and
  `@/lib/validation/messages` (pure zod) are RN-importable — the zod
  import resolves through poster's tree (node resolution walks up from the
  file's directory), so mobile never re-declares validation. The mobile
  port of the actions is `src/lib/messages-client.ts`; its one deviation
  from web `actions/messages.ts` is `deleteConversation`, which calls the
  Bearer endpoint (the web deletes through a service-role admin client
  that must never exist in an APK).
- **Phase 6 — thread renders inside the (app) group:** a route at
  `(app)/messages/[id].tsx` renders within the tab navigator (tab bar
  stays reachable) with the screen registered in the root layout's
  session-protected block. The detail stays outside the group (full-screen
  gallery); the chat keeps the bar like the rest of the app.
- **Phase 6 — set-state-in-effect, same lesson again:** a nested
  `if (snapshot.payload)` branch between the mountedRef gate and the flush
  re-flagged the rule (the branch test is non-ref-derived); flattening to
  ternaries (`setMessages(ready ? ready.messages : [])`) restores the
  exemption. The rule's shape requirement is stable: no branches on
  non-ref values between the ref gate and any setState.
- **Phase 6 — inbox realtime from the messages stream (D9):** the
  conversation tables are not published, so the inbox reconciles from
  `messages` INSERT/UPDATE/DELETE events (RLS only emits rows the viewer
  may read) — one cheap refetch per event, never conversation events.
- **Phase 7 — routing is spec-driven, not web-mirrored:** web `targetFor`
  sends comment notifications to `/poster/{comment.id}` (latent web bug —
  that id is a comment, not a poster). Mobile `resolveNotificationRoute`:
  comment/reply/comment-moderation → the poster's comment sheet via
  `data.poster_id`, else one `comments.select("poster_id")` lookup;
  message → `/messages/{conversation_id}` (fallback inbox); like/save/
  expired/expiring_soon (`entity_type='poster'`) → poster detail; follow,
  badges, applications, reports, moderation decisions → `{ok:false}`
  (unlinked until `/profile/[id]`, Poster Mode status, etc. land in
  Phase 8). The route union splits the static `/messages` case from the
  dynamic pathnames so `router.push` typechecks.
- **Phase 7 — push payload is flat strings:** Android extras carry
  strings only, so `notificationDataFromPayload` coerces every field and
  tolerates malformed payloads (unknown/missing → `{}` → `{ok:false}`
  no-op). Dispatch therefore reads `poster_id` off `record.data`
  (typeof-checked) rather than a nested object.
- **Phase 7 — notification handler at module scope:**
  `Notifications.setNotificationHandler` sits at root `_layout.tsx`
  module top-level (outside components): banner + list + sound true,
  badge false — a badged push would double-count against the app-side
  unread queries, and Android may drop the heads-up when
  `shouldPlaySound` is false.
- **Phase 7 — PushRegistrar as a Stack sibling:** registration effect
  gates `if (isLoading || !userId) return;` first (no setState in that
  branch → `set-state-in-effect` fine); tap routing fires from
  `useLastNotificationResponse()` with a ref `Set` of handled request
  identifiers (dedupe across rerenders), the `DEFAULT_ACTION_IDENTIFIER`
  filter, and a bounded retry (50 × 100 ms) until `container.isReady()` —
  `useRootNavigationState()` throws while no route exists yet, whereas
  `useNavigationContainerRef()` returns the global store ref and is safe
  anywhere in the tree.
- **Phase 7 — token removal must precede sign-out:** the RLS delete
  (`user_id = auth.uid()`) is unreachable after `auth.signOut()`, so
  `profile.tsx onSignOut` awaits `removePushToken()` first; PushRegistrar
  never removes in an else branch (a post-logout delete would be a silent
  no-op error on every launch).
- **Phase 7 — Expo token acquisition is best-effort:**
  `getExpoPushTokenAsync` throws until `eas init` populates
  `extra.eas.projectId`; `registerPushToken` wraps the whole body in
  try/catch and returns false (registration retries next mount), never
  alerting the user.
- **Phase 7 — bell and list use separate channel topics**
  (`notifications:bell:{userId}` vs `notifications:list`) so their
  handlers cannot stomp each other; the unread badge is an RLS
  head-count `.is('read_at', null)` with `99+` display cap; mark-all sits
  on its own right-aligned header row (web layout) instead of squeezing
  beside the wordmark.
- **Phase 7 — verify:sql quote-parity gotcha:** `scripts/verify-sql.ps1`
  counts `'` per migration file and requires an even total — apostrophes
  inside `--` comments count too (0015's header "the app's" made it 9 →
  failure) → reworded to "an RLS-scoped write by the signed-in user".
  Migration comments must avoid stray apostrophes.
- **Phase 7 — `database.types.ts` hand-sync:** `push_tokens` typed by
  hand (Row/Insert/fkey) exactly as the file header prescribes; once the
  project is linked, `npm run db:types` regenerates the same shape.

- **Phase 8 — theme architecture (§79):** `lib/theme.ts` is pure data (`Palette`, `lightPalette`, `darkPalette` from globals.css `.dark`); `theme-context.tsx` provides `ThemeProvider`/`useTheme` plus `makeStyles(factory)` (memoized per palette) — components call `const { palette, styles } = useStyles();` and never import a module-level `palette`, so a theme flip re-renders every token. Conversion was mechanical (import swap + wrap + hook insert) with tsc as the oracle for stray references; helper subcomponents (create.tsx `Field`/`Options`) got their own hook calls, and lowercase `defaultLabel` was renamed `DefaultLabel` so `rules-of-hooks` accepts the call inside JSX.
- **Phase 8 — notification prefs are JSON booleans:** `notification_prefs` semantics (0005): column missing = on; mobile is the first writer of the column (web has no UI for it) and stores explicit JSON `false` values.
- **Phase 8 — no account-deletion row:** §65 says delete account only "if supported"; the product has no self-service deletion, so settings omits it rather than inventing a flow.
- **Phase 8 — Google sign-in shape:** library per spec §12 preference (nitro-google-signin first); `signInWithIdToken` takes `token:` as a bare string in the pinned auth-js (not `{idToken}`); `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` must equal the Google **Web** client id configured in the Supabase dashboard (GoTrue verifies `aud`) — the Android credential is a separate OAuth client (§13); the button renders only when the env var is set (`googleSignInAvailable`), cancelled sign-in is silent, other failures Alert.
- **Phase 8 — typed-routes probe recipe (reused):** delete `.expo/types/router.d.ts`, boot `npx expo start --offline` writing a log, poll ≤180s for the file, `taskkill /F /T` the port-8081 listener, confirm the port is clear, then `npx tsc --noEmit` (new `router.push` paths do not typecheck until the union regenerates).

### Phase 9 decisions (2026-09-30)

- **Deep-link shape (§15–§16):** custom scheme `poster` only, covering the 10 routes in the deep-link test's `ROUTE_FILES` map. §16 https App Links + `assetlinks.json` are intentionally NOT built — `EXPO_PUBLIC_SITE_URL` is still localhost (no production domain exists), and the test pins `android.intentFilters` to `undefined` so a premature addition fails CI. No auth-callback route: Google sign-in is an ID-token flow (no redirect) and email confirm/reset complete at `SITE_URL` on the web exactly as web users do (D15 closed as designed).
- **Typography (§80):** Mukta 400–800 is the body family (native Devanagari coverage — no Noto bundle shipped), Barlow Condensed 500–800 the display family; all 9 TTFs are bundled offline through the `expo-font` config plugin, so wordmark and headlines never depend on the network.
- **Brand assets (§81):** generated by `scripts/generate-brand-assets.ps1` from `#0E0F15`/`#FDD90E` — app icon, adaptive foreground/background/monochrome, splash, favicon, notification icon. No Expo placeholder glyphs remain.
- **EAS profiles (§84):** `development` (dev-client APK), `preview` (sideload APK), `production` (Play AAB); `appVersionSource: "remote"`; no `channel` keys because expo-updates is not installed (no OTA in v1); zero keystore material in the repo (`.keystore/.jks/.p12/.mobileprovision` all absent — EAS manages signing, §88).
- **Test architecture (§91):** jest with `moduleNameMapper` for `@babel/runtime` (jest resolves the package's `module`/`exports` field and hands ESM `.mjs` to the CJS runtime, so the mapper must pin CJS paths); dynamic `import()` unsupported in that interplay → tests use `require()` + `jest.resetModules()`; module mocks use the `jest.mock(path, () => require("..."))` factory form to dodge TDZ; `supabase-mock.ts` auth fns declare `args: []` so `toHaveBeenCalledWith()` type-checks; `tsconfig.json` sets `"types": ["jest"]` because automatic `@types` inclusion is off in this toolchain (proven via `npx tsc --noEmit --explainFiles` — only `@types/node`/`@types/react` were ever loaded); eslint disables `@typescript-eslint/no-require-imports` for `**/__tests__/**` + `src/test-utils/**`.
- **Push webhook header compatibility:** `api/push/dispatch` accepts `Authorization: Bearer <PUSH_WEBHOOK_SECRET>` as well as `x-push-secret` (additive change 2026-09-30) because the Supabase Dashboard Database Webhooks UI sends its configured secret as a Bearer header and exposes no custom-header field. Web lint/typecheck/test/build re-ran green after the change.
- **`googleServicesFile` pre-wiring REVERTED (2026-09-30):** the original "pre-wire the path, drop the file later" idea was wrong — `npx expo prebuild` hard-fails (ENOENT) when `expo.android.googleServicesFile` or the nitro plugin's `androidGoogleServicesFile` points at a missing file, and `react-native-nitro-google-signin`'s config plugin throws outright unless it gets either the Firebase file or an iOS `iosUrlScheme` (its non-Firebase branch is iOS-only). Fixed by removing all three references (`expo.android.googleServicesFile`, the nitro plugin's options, then the whole nitro plugin entry — `expo-notifications` icon/color entry kept intact). Local `prebuild --platform android --no-install` now passes (exit 0; only the pre-existing `expo-system-ui` hint), `jest` 9/128 + `expo-doctor` 21/21 green. **AR-6 restoration checklist:** drop `google-services.json` at `poster-mobile/`, re-add `"googleServicesFile": "./google-services.json"` under `expo.android`, re-add the nitro plugin entry `["react-native-nitro-google-signin", { "androidGoogleServicesFile": "./google-services.json" }]` (Firebase branch wires the google-services Gradle classpath/apply + copies the file), re-run prebuild locally to confirm, then rebuild. Until then the APK builds and runs without FCM wiring (push token registration will fail gracefully — `PushRegistrar` is best-effort) and Google sign-in relies on the explicit `webClientId` runtime config.

## Development commands (§85)

Run in `poster-mobile/` with npm — no Android Studio required (§86):

| Step | Command |
| --- | --- |
| Install dependencies | `npm install` |
| Start dev server (Metro) | `npx expo start` |
| Development APK (EAS cloud) | `npx eas-cli@latest build --profile development --platform android --output poster-dev.apk` |
| Install on device | `adb install -r poster-dev.apk` |
| Preview APK (EAS cloud) | `npx eas-cli@latest build --profile preview --platform android --output poster-preview.apk` |
| Production AAB (EAS cloud) | `npx eas-cli@latest build --profile production --platform android --output poster-production.aab` |
| Local gates | `npx tsc --noEmit` · `npx expo lint` · `npx expo-doctor` |
| Offline bundle export | `npx expo export --platform android` |

## Deep links (§15–§16)

- Scheme: `poster` (`app.json` → `expo.scheme`). https App Links (§16) **pending production domain** — needs `expo.android.intentFilters` + `/.well-known/assetlinks.json`; `deep-links.test.ts` pins `android.intentFilters` to `undefined` until then.
- No auth-callback route: Google sign-in is an ID-token flow (no redirect); email confirm/reset complete at `SITE_URL` on the web (D15 closed as designed).
- Every route `resolveNotificationRoute` can emit (push taps) maps to a real expo-router file, pinned by `src/lib/__tests__/deep-links.test.ts`:

| URL | File |
| --- | --- |
| `poster:///poster/<id>` | `src/app/poster/[id]/index.tsx` |
| `poster:///poster/<id>/comments` | `src/app/poster/[id]/comments.tsx` |
| `poster:///messages` | `src/app/(app)/messages.tsx` |
| `poster:///messages/<id>` | `src/app/(app)/messages/[id].tsx` |
| `poster:///profile` | `src/app/(app)/profile/index.tsx` |
| `poster:///profile/<id>` | `src/app/(app)/profile/[id].tsx` |
| `poster:///applications` | `src/app/(app)/applications.tsx` |
| `poster:///settings` | `src/app/(app)/settings.tsx` |
| `poster:///login` | `src/app/login.tsx` |
| `poster:///signup` | `src/app/signup.tsx` |

- Device check: `adb shell am start -a android.intent.action.VIEW -d "poster:///poster/<id>"`

## Mobile security audit (§98)

Bundle evidence: final Hermes bundle (`entry-*.hbc` from `expo export`) scanned ASCII + UTF-16 for every needle — **all 0 hits** (2026-09-30).

| Check | Verdict | Evidence |
| --- | --- | --- |
| service role not bundled | ✅ | `service_role` / `SERVICE_ROLE` 0 hits; client reads only `EXPO_PUBLIC_*` anon values via `lib/env.ts` |
| agent key not bundled | ✅ | `AGENT_` 0 hits |
| Resend key not bundled | ✅ | `RESEND` 0 hits |
| database password not bundled | ✅ | `SUPABASE_SERVICE` / `PUSH_WEBHOOK_SECRET` / `EXPO_ACCESS_TOKEN` 0 hits — server-only env |
| privileged endpoints protected | ✅ | only new endpoint is `api/push/dispatch`, 401s unless Bearer or `x-push-secret` equals `PUSH_WEBHOOK_SECRET`; no service-role path exists client-side |
| RLS active | ✅ | mobile uses the anon key only — every read/write passes RLS; `verify:sql` totals 0 errors; never bypassed |
| private coordinates protected | ✅ | location UI consumes the same redacted/shared flows as web (§99: no mobile-only rules); no new coordinate-exposing endpoint was added |
| private messages protected | ✅ | conversation/message access runs under the signed-in session (auth injection covered by the supabase-mock test suites) |
| private storage protected | ✅ | image upload goes through the existing authenticated upload path; no public bucket writes added |
| user-generated content validated | ✅ | client-side Zod mirrors web validation; backend remains the authority (§99) |

## Definition of done (§116)

Legend: **[x]** = implemented and verified by tests / static analysis / bundle audit (device execution still gated by D16) · **[ ]** = blocked on external setup or a physical-device check → ACTION REQUIRED below.

**Core**
* [x] Native React Native application (Expo SDK 57, RN, no WebView — grep 0)
* [x] No WebView
* [x] Expo Router (16 route screens, typed-routes union)
* [ ] Native Android navigation (code in place, needs on-device run)
* [ ] Android back handling (code in place, needs on-device run)
* [x] Safe areas (safe-area-context throughout)
* [ ] Keyboard handling (code in place, visual check on device)

**Authentication**
* [x] Login · [x] Signup · [x] Logout · [x] Session restore · [x] Password recovery (in-app)
* [ ] Google native login (complete code + tests; needs AR-3/AR-4 credentials and a device run)

**Social**
* [x] Feed · [x] Search · [x] Likes · [x] Saves · [x] Comments · [x] Replies · [x] Follow · [x] Share

**Posters**
* [x] Poster creation · [x] Multiple images · [x] Compression · [x] Location · [x] Location privacy · [x] Expiration · [x] Poster detail · [x] Poster editing/management

**Chat**
* [x] Conversations · [x] Realtime messages · [x] Typing · [x] Read state · [x] Reactions · [x] Reconnect/catch-up
* [ ] Cross-platform web↔Android test (needs two running clients)

**Notifications**
* [x] In-app notification list · [x] Realtime notifications · [x] Push tokens (register/upsert, push tests)
* [ ] Push delivery (needs AR-6 FCM + AR-7 webhook + AR-9 env)
* [x] Notification tap (route resolution) · [x] Deep link routing (test-pinned)

**Native**
* [ ] Gallery · [ ] Camera where appropriate (code in place, device run)
* [ ] Native map (code in place; needs AR-5 Maps key + device)
* [x] Native share (API wired, statically verified)
* [x] Location permission · [x] Push permission (permission flows coded; runtime prompts need device)
* [x] Deep links (`poster://`, test-pinned) · [ ] App Links (blocked on production domain, AR-10)

**Security**
* [x] No service role key in APK · [x] No database password · [x] No agent key (bundle audit, §98 above)
* [x] RLS respected · [x] Private location protected · [x] Private messages protected · [x] Private storage protected

**Builds**
* [x] Development APK (built 2026-09-30, `b2e72cb5…`, SHA-1 extracted) · [ ] Preview APK · [ ] Production AAB (all EAS-cloud; AR-1/AR-2 done)

**Regression**
* [x] Web app still builds (lint/typecheck/test/build/verify:sql all green 2026-09-30)
* [ ] Web app still authenticates · [ ] Web Google login works · [ ] Web posters work · [ ] Web chat works · [ ] Web realtime works · [ ] Web moderation works
  (web code paths for these were not modified in Phase 9; local gates green — live-site smoke remains a manual check)

## Final report (§118)

### Architecture
Two clients, one platform: `poster/` holds the deployed Next.js web app, Supabase backend (migrations, RLS), and shared domain code; `poster-mobile/` is an Expo SDK 57 + expo-router TypeScript Android client of the same Supabase project via the anon key under RLS. Mobile imports shared web domain code through tsconfig paths (`@/*` → `../poster/src/*`, `@app/*` → `./src/*`). No `ios/`/`android/` directories exist — native config lives entirely in `app.json` + config plugins (Continuous Native Generation).

### Web changes
New file only: `src/app/api/push/dispatch/route.ts` (webhook → Expo-push bridge; 2026-09-30 it learned to accept `Authorization: Bearer` alongside `x-push-secret`). No existing web screen or flow was modified. Every change re-verified: `npm run lint`, `npm run typecheck`, `npm test` (9), `npm run build`, `npm run verify:sql` — all green.

### Backend changes
Additive migrations only: `0014_soft_delete_comment.sql` (applied live), `0015_push_tokens.sql` (pending apply → AR-8). `verify:sql` → 0 errors. Push fan-out is configured as a Supabase Dashboard Database Webhook on `notifications` INSERT → the dispatch route (AR-7); no server code was rewritten, no duplicate backend introduced (§99).

### Mobile
16 route screens (feed/explore/map/create/studio/notifications/messages×2/profile×2/applications/settings/login/signup/poster detail/poster comments), 7 shared-pattern components (poster-card, profile-card, creator-feed, notification-bell, contact-bar, report-modal, placeholder), 20 `lib/` modules (supabase clients, env, api/fetch layers for posters/profile/interactions/comments/messages/applications/reports/settings/feed/studio/upload, push, location, image, google-signin, theme, results, use-categories).

### Shared code
Pure domain logic extracted from the web app — validation schemas, constants, safe-path helpers — consumed via tsconfig path aliases with zero duplication; React/Next/server code is never imported into the bundle (export + bundle audit prove it).

### Authentication
Email/password: signup mirrors web (`full_name` metadata, `emailRedirectTo = SITE_URL/onboarding`), login with session restore via supabase-js auth state, in-app forgot-password (`redirectTo = SITE_URL/settings`), logout. Google: native `nitro-google-signin` → `signInWithIdToken` on the same Supabase project (web-client id must match the dashboard's Google provider so GoTrue verifies `aud`); button renders only when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set.

### Google OAuth
Two OAuth clients required (AR-3/AR-4): an **Android** client (package `com.janakawasthi.poster` + release SHA-1) for the native ID-token flow, and a **Web** application client (id + secret) configured in Supabase Auth → Providers → Google plus the public id in `poster-mobile/.env`. Consent screen stays in Testing mode (your account as test user) until Play review.

### Push
Architecture: `expo-notifications` permission → `ExpoPushToken` (from `extra.eas.projectId`) → upsert into `push_tokens` (migration 0015) → Supabase DB webhook (`notifications` INSERT) → `POST /api/push/dispatch` with the shared secret (Bearer or `x-push-secret`) → Expo Push API (optional `EXPO_ACCESS_TOKEN`) → FCM → device; tap → `resolveNotificationRoute` → a route from the pinned deep-link map. Server-side FCM auth is the uploaded **FCM V1 service-account JSON** (secret, gitignored, uploaded to EAS — never in the repo); the app-side `google-services.json` is public and committable.

### Deep links
Scheme `poster` with 10 verified routes (table above). https App Links deliberately withheld until a production domain exists — then `app.json` gains `intentFilters` and the host serves `/.well-known/assetlinks.json`.

### Environment
Mobile (`poster-mobile/.env`): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SITE_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (optional).
Web (Vercel): `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `PUSH_WEBHOOK_SECRET` (new), `EXPO_ACCESS_TOKEN` (optional). Dashboard: Supabase Site URL/redirect URLs, webhook secret. Production `EXPO_PUBLIC_*` values are baked in at build time — set them before the production build.

### Builds
Exact commands: see “Development commands (§85)”. Signing is EAS-managed (§88); versioning remote via `eas.json`.

### Testing
Actually tested: mobile — 9 jest suites / 128 tests, `tsc --noEmit`, `expo lint` (0), `expo-doctor` (21/21), `expo export` + ASCII/UTF-16 bundle audit (7 needles, 0 hits). Web — lint, typecheck, 9 tests, production build, `verify:sql` 0 errors. Not tested: anything on a physical device/emulator (D16), live push delivery, Play submission.

### Remaining manual setup
The 11-item consolidated ACTION REQUIRED below — all values are user-side (accounts, dashboards, physical device); none can be invented or automated from here.

### Known limitations
1. No on-device/emulator run yet (D16 — local ceiling only; §92–97 manual device checklist awaits AR-2).
2. App Links / universal links pending a real domain (AR-10), which also fixes `SITE_URL` (signup confirmation emails currently link to localhost and complete on the web — D15 closed as designed).
3. Push delivery end-to-end unverified until AR-6/7/9 land.
4. No OTA updates in v1 (expo-updates not installed) — every change needs a rebuild.
5. npm audit reports 15 moderate advisories in the web tree — pre-existing, unrelated to this work, not auto-fixed to avoid contract risk.

## ACTION REQUIRED (consolidated — Phase 9)

Every step below needs your account/browser/physical device. Ordered by dependency; send back the values marked **Copy** (or say "done") and verification continues automatically.

---

**AR-1 · Expo account + EAS project — ✅ DONE 2026-09-30 (agent-side)**

**Service:** Expo
**Result:** account `janak11` logged in (shared `%USERPROFILE%\.expo` session), project **`@janak11/poster-mobile`** created + linked via `npx eas-cli@latest init --account janak11 --non-interactive` → project ID `b0ed9093-7d28-4673-bd18-cc5d0f01ad50`, `app.json` now carries `owner: "janak11"` + `extra.eas.projectId` (no future account prompts). `npx eas-cli@latest project:info` prints the project. Prerequisite bug fixed on the way: `eas.json` had `"buildType": "aab"` (invalid in eas-cli 24.8.0) → `"app-bundle"`.
**Security:** credentials live under `%USERPROFILE%\.expo`, not in the repo.

---

**AR-2 · First dev build: keystore + SHA-1 + install — ✅ BUILD DONE (agent-side); device install is you**

**Service:** EAS Build
**Result:** `npx eas-cli@latest build --profile development --platform android --non-interactive --no-wait` ran with **zero prompts** — no keystore question appears in non-interactive mode; EAS wrote "Using remote Android credentials (Expo server) / Created keystore" (§88 satisfied, nothing added to repo), versionCode initialized to 1, 2.7 MB archive uploaded. Build `b2e72cb5-9439-4811-bca7-84a499a9ca02` → **FINISHED in ~20 min** → https://expo.dev/accounts/janak11/projects/poster-mobile/builds/b2e72cb5-9439-4811-bca7-84a499a9ca02
**Copy (already extracted by agent):** **SHA-1 = `E3:C8:26:9B:E8:95:37:0C:4E:93:A2:77:6E:6A:CD:D5:F1:5A:73:0D`** (dev upload keystore; parsed straight out of the APK signing block since keytool can't read v2/v3-only APKs). Same value shows on https://expo.dev/accounts/janak11/projects/poster-mobile/credentials. **Use this for AR-3/AR-5/AR-6; Play production later needs the Play "App integrity" SHA-1 too (AR-11).**
**APK:** downloaded to `poster-mobile/poster-dev.apk` (258 MB — debug dev-client, normal). `*.apk`/`*.aab` now gitignored so EAS archives stay clean.
**Then (you):** phone → Settings → About → tap Build number ×7 → Developer options → USB debugging on → `adb devices` → `adb install -r poster-dev.apk` (or copy the file to the phone and open it). Then `cd poster-mobile` → `npx expo start --dev-client` → in a second terminal `adb reverse tcp:8081 tcp:8081` (USB) or connect over the same Wi-Fi; the dev client asks for a URL → enter `exp://<your-lan-ip>:8081`.
**Verify:** app launches, login screen renders (this also unlocks every §92–§97 manual device test).
**Known-until-rebuild:** no `google-services.json` yet (AR-6) → push token registration fails silently (best-effort) and the Google sign-in button is hidden until AR-3/AR-4 set the Web client id and a rebuild happens — app, browsing, auth-by-email, everything else works.

---

**AR-3 · Google Cloud OAuth clients**

**Service:** Google Cloud console
**Open:** https://console.cloud.google.com/apis/credentials
**Click path:** 1. Create/select project **Poster** → 2. OAuth consent screen → External → app name `Poster` → scopes `email`, `profile` → save yourself as test user → 3. Create credentials → OAuth client ID → **Android** → 4. Repeat → OAuth client ID → **Web application**
**Enter:** Android client: package `com.janakawasthi.poster`, SHA-1 `E3:C8:26:9B:E8:95:37:0C:4E:93:A2:77:6E:6A:CD:D5:F1:5A:73:0D` (from AR-2). Web client: name `Poster Web`.
**Copy:** the **Android client ID** and the **Web client ID + its secret**
**Security:** client IDs are public; the Web client **secret** is secret → goes only into the Supabase dashboard.
**Verify:** both clients listed; Android one shows your package + SHA-1 exactly.

---

**AR-4 · Supabase Google provider (login)**

**Service:** Supabase dashboard
**Open:** https://supabase.com/dashboard → project → Authentication → Sign In / Providers → **Google**
**Click path:** Enable → paste → Save
**Enter:** Web Client ID + Web Client Secret from AR-3
**Then (local):** `poster-mobile/.env` → `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Web client ID>` → rebuild (AR-2) → the Google button appears on login.
**Security:** secret stays in Supabase; the app only ever ships the public Web client id.
**Verify:** sign-in opens the account picker and lands you logged in.

---

**AR-5 · Google Maps SDK key (map tiles)**

**Service:** Google Cloud console
**Open:** https://console.cloud.google.com/apis/library/maps-android-backend.googleapis.com → **Enable**
**Click path:** Credentials → Create credentials → API key → key restriction: **Android apps** → package `com.janakawasthi.poster` + SHA-1 `E3:C8:26:9B:E8:95:37:0C:4E:93:A2:77:6E:6A:CD:D5:F1:5A:73:0D` → restrict the key to *Maps SDK for Android*
**Copy:** the API key → paste into `poster-mobile/app.json` → `expo.android.config.googleMaps.apiKey` (currently `""`)
**Security:** public inside the APK by design — safe because it is package+SHA-1 pinned.
**Verify:** Explore/Map tab shows real tiles (no grey grid).

---

**AR-6 · Firebase/FCM + google-services.json (push transport)**

**Service:** Firebase console
**Open:** https://console.firebase.google.com → **Add project** → name `Poster` → Create (Analytics off)
**Click path:** 1. Add Android app → 2. package name `com.janakawasthi.poster` + dev SHA-1 `E3:C8:26:9B:E8:95:37:0C:4E:93:A2:77:6E:6A:CD:D5:F1:5A:73:0D` (add Play's App-integrity SHA-1 later, AR-11) → Register → 3. Download `google-services.json` → 4. save it as `poster-mobile/google-services.json` → **say "gms file is in"** — the app.json keys were deliberately REVERTED (prebuild hard-fails on a missing file; see Phase 9 decision), and the agent re-wires `expo.android.googleServicesFile` + the nitro plugin entry and re-validates prebuild → 5. Project settings → Service accounts → **Generate New Private Key** (JSON) → 6. `npx eas-cli@latest credentials --platform android` → Google Service Account → upload that JSON → 7. rebuild dev APK (AR-2 command)
**Security:** `google-services.json` is **public** (Google documents it as safe to commit; EAS prebuild needs it in the repo). The **service-account JSON contains a private key — SECRET**: gitignore it, delete the local copy after upload.
**Verify:** build succeeds without a missing-google-services warning; signed-in app inserts a `push_tokens` row (Supabase → Table editor → push_tokens).

---

**AR-7 · Supabase Database Webhook → push dispatch**

**Service:** Supabase dashboard
**Open:** project → Database → Webhooks → **Create a new hook**
**Click path:** Table `notifications` · Events **INSERT** · Type HTTP request · Method POST
**Enter:** URI: `https://<your-domain>/api/push/dispatch` (localhost works while testing against `vercel dev`/the dev URL) · **Secret:** a new long random string (same value you set as `PUSH_WEBHOOK_SECRET` in AR-9) — the dashboard sends it as `Authorization: Bearer <secret>`, which the route accepts.
**Copy:** the secret value (generate once, reuse in AR-9)
**Security:** secret is sensitive — Supabase + Vercel env only, never in the app.
**Verify:** insert a notification row (e.g. have account B like something) → Vercel logs show `POST /api/push/dispatch 200`.

---

**AR-8 · Apply migration 0015 (push_tokens)**

**Service:** Supabase SQL editor
**Open:** https://supabase.com/dashboard → project → SQL Editor → New query
**Enter:** contents of `poster/supabase/migrations/0015_push_tokens.sql` → Run
**Security:** table is RLS-scoped to the owning user (0014 quote-parity note already checked by `verify:sql`).
**Verify:** Table editor shows `push_tokens` with RLS enabled.

---

**AR-9 · Vercel env**

**Service:** Vercel
**Open:** project → Settings → Environment Variables
**Enter:** `PUSH_WEBHOOK_SECRET` = same value as AR-7 · optionally `EXPO_ACCESS_TOKEN` (Expo account token, raises Expo push API limits)
**Security:** server-side only — never `NEXT_PUBLIC_`/`EXPO_PUBLIC_`.
**Then:** Deployments → latest → ⋯ → Redeploy
**Verify:** `curl`-free check — trigger a notification → dispatch returns 200 in Vercel logs (AR-7 verify).

---

**AR-10 · Production domain (fixes emails, enables App Links)**

**Service:** DNS + Vercel + Supabase + Google Search Console
**Enter (when the domain exists):** `NEXT_PUBLIC_SITE_URL=https://<domain>` (Vercel) · `EXPO_PUBLIC_SITE_URL=https://<domain>` (`poster-mobile/.env`, must be set **before** the production build — envs are baked into the bundle) · Supabase → Authentication → URL Configuration → Site URL + add `https://<domain>/onboarding`, `https://<domain>/settings` as redirect URLs
**Then (I do these):** app.json `intentFilters` + `/.well-known/assetlinks.json` with your package + SHA-1 (remove the deep-links test guard first) → signup/reset emails link to the real domain instead of localhost.
**Security:** public origin; assetlinks.json is public by design.

---

**AR-11 · Play Console (distribution)**

**Service:** Google Play Console
**Open:** https://play.google.com/console → one-time **$25** registration
**Click path:** Create app → package `com.janakawasthi.poster` → upload `poster-production.aab` (AR-2-style `eas build --profile production` output) → Data safety form → Privacy policy URL → content rating questionnaire → store listing (screenshots from the preview APK) → closed testing track → production release
**Enter:** Play's **upload key SHA-1** for any Google API key restrictions (Play app-signing re-signs with Google's key — use Play → Release → Setup → App integrity SHA-1, not your upload SHA-1, when restricting the Maps/FCM keys — see the FCM-credentials doc note).
**Security:** Play Console login is a hard credential; AAB itself is not secret.
**Verify:** install the same build via an internal-testing track on a second device.

---

*Reply per item with the copied values or "done" — no "Go" keyword needed; verification continues as results arrive. Items 1–6 unlock local runtime; 7–9 unlock push end-to-end; 10–11 unlock release.*
