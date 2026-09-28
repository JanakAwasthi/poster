# Poster — External Setup Guide

Every manual step Poster cannot do for you, with exact URLs and click paths.
Work top to bottom. Update [SETUP_CHECKLIST.md](./SETUP_CHECKLIST.md) as you go.

> **Secret rule:** never paste secrets (service-role keys, OAuth client secrets, API keys,
> database passwords) into this chat. Put them in `.env.local` only. `.env.local` is
> git-ignored. Never commit it.

---

## 1. Supabase — project, database, auth, storage, realtime

### SERVICE
Supabase (Postgres + Auth + Google OAuth + Storage + Realtime + Row-Level Security).

### WHY
Poster needs a relational database with strong authorization, file storage for poster
images, realtime channels for chat/notifications, and Google sign-in. Supabase provides all
five in one project, so Poster does not need Firebase or a separate API server.

### OPEN
1. `https://supabase.com/`
2. Click **Start your project** → sign in with GitHub (recommended) or email.

### CLICK PATH — create the project
1. Click **New project**.
2. **Organization**: pick your personal organization, or click **Add organization** → name it
   `Poster` → **Create organization**.
3. **Project name**: `Poster`
4. **Database password**: click **Generate a password**, then copy it into a password
   manager. You will NOT need it in day-to-day development — only if you connect directly
   to Postgres. Do not paste it in chat.
5. **Region**: choose the lowest-latency region available to you. For Nepal the usual
   options are `South Asia (Mumbai)` / `ap-south-1` or `Southeast Asia (Singapore)` /
   `ap-southeast-1`. Pick whichever the dashboard currently offers that is geographically
   closest. Do not worry if the exact label differs — pick the nearest Asian region.
6. Click **Create new project**. Wait ~2 minutes for provisioning.

### CLICK PATH — copy the public configuration
1. Open the project → left sidebar → **Project Settings** (gear icon) → **API**.
2. Copy:
   - **Project URL** → `.env.local` as `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / public** key → `.env.local` as `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     (newer dashboards may label this **Publishable key** — either is fine and both are public)

### CLICK PATH — copy the server-only secret
1. Same **Project Settings → API** page.
2. Copy **service_role** secret → `.env.local` as `SUPABASE_SERVICE_ROLE_KEY`

> **SERVER ONLY — NEVER expose this to the browser.**
> It bypasses every row-level security policy. Never put it in any `NEXT_PUBLIC_*` variable,
> never `console.log` it, never import it into a client component.

### WHERE TO PUT IT
```env
# .env.local
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...        # SERVER ONLY
```

### IMPORTANT
| Value | Public? |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public — designed for the browser |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public — RLS is the real protection |
| `SUPABASE_SERVICE_ROLE_KEY` | **SECRET — server only** |
| Database password | **SECRET** — password manager only |

### VERIFY
```bash
npm run dev
# then open http://localhost:3000/api/health
```
Expected JSON:
```json
{ "ok": true, "database": "ok", "auth": "ok", "storage": "ok", "time": "..." }
```

---

## 2. Apply the database schema

### SERVICE
Supabase SQL Editor (runs the migrations in `supabase/migrations/`).

### WHY
Tables, foreign keys, indexes, triggers, functions and row-level security policies.

### CLICK PATH
1. Supabase Dashboard → your project → left sidebar → **SQL Editor**.
2. Click **New query**.
3. Open each file in `supabase/migrations/` **in filename order** and paste its entire
   contents, then click **Run** (or press Ctrl+Enter). Repeat until all files are run.
4. Confirm no red errors appear.

> Migrations are ordered by filename (`0001_…`, `0002_…`). Run them in that order.

### VERIFY
1. Left sidebar → **Table Editor** → you should see: `profiles`, `posters`, `categories`,
   `comments`, `conversations`, `messages`, `notifications`, `reports`,
   `poster_applications`, …
2. Left sidebar → **Authentication → Policies** → the tables above show policies
   (not "RLS disabled").
3. Left sidebar → **Database → Extensions** → `pg_cron` and `pgcrypto` are enabled
   (the migration enables them automatically; if not, enable manually).

---

## 3. Storage buckets

### SERVICE
Supabase Storage.

### WHY
Poster images, avatars, and optional report evidence.

### CLICK PATH
1. Left sidebar → **Storage** → **Buckets** → **New bucket**.
2. Create these three buckets (set **Public bucket** = OFF for all three — Poster serves
   images through signed URLs / a public render route, see below):

| Bucket name | Public | File size limit | Allowed MIME types |
| --- | --- | --- | --- |
| `posters` | OFF (private) | 8 MB | `image/jpeg`, `image/png`, `image/webp`, `image/avif` |
| `avatars` | OFF (private) | 2 MB | `image/jpeg`, `image/png`, `image/webp` |
| `evidence` | OFF (private) | 5 MB | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` |

3. Click **Save** for each.

> If your dashboard's bucket dialog only offers a **Public bucket** toggle, leave it **off**.
> Poster's `/api/image` route resolves storage paths into usable URLs with access checks.

### VERIFY
Storage → Buckets → the three buckets are listed. Then upload nothing by hand — Poster
validates/compresses/renames uploads itself; test via the app later (create a poster).

---

## 4. Google OAuth — "Continue with Google"

### SERVICE
Google Cloud Console → OAuth client.

### WHY
One-click sign-in. Supabase brokers the flow; you only need to register Poster with Google.

### OPEN
`https://console.cloud.google.com/apis/credentials`

### CLICK PATH — project
1. Top-left project dropdown → **New Project**.
2. Project name: `Poster` → **Create** → wait, then select `Poster` in the dropdown.

### CLICK PATH — OAuth consent screen
1. Left sidebar → **APIs & Services** → **OAuth consent screen**.
2. User type: **External** → **Create**.
3. App information:
   - App name: `Poster`
   - User support email: your email
   - Developer contact: your email
4. **Scopes** → **Add or remove scopes** → select `email` and `openid` and
   `profile` → **Update**.
5. **Test users** → **Add users** → add the Google addresses you will sign in with.
6. **Save and continue** through the steps.

> While the app is in "Testing" status only added test users can sign in. To open it up
> later, click **Publish app** on the OAuth consent screen.

### CLICK PATH — client credentials
1. Left sidebar → **APIs & Services** → **Credentials**.
2. **Create credentials** → **OAuth client ID**.
3. Application type: **Web application**.
4. Name: `Poster Web`.
5. **Authorized JavaScript origins** → **Add URI**:
   ```
   http://localhost:3000
   ```
   Production later:
   ```
   https://your-app.vercel.app
   ```
6. **Authorized redirect URIs** → **Add URI** — this is Supabase's callback, NOT yours:
   ```
   https://xxxxxxxxxxxx.supabase.co/auth/v1/callback
   ```
   (use your real Project URL from step 1). Add the same pattern for production only if your
   Supabase URL changes (it does not — one entry covers both).
7. **Create** → a dialog shows **Client ID** and **Client secret**.

### WHAT TO COPY
- **Client ID** and **Client secret** → these go into the **Supabase dashboard**, not into
  `.env.local`.

### WHERE TO PUT IT (Supabase side)
1. Supabase Dashboard → **Authentication** → **Sign In / Providers** (older UI:
   **Authentication → Providers**).
2. Click **Google** → toggle **Enable Sign in with Google** ON.
3. Paste **Client ID** and **Client secret**.
4. **Save**.

> **SECRET:** the Google Client secret lives only in the Supabase dashboard. Never put it in
> `.env.local`, never in client code.

### IMPORTANT
- `.env.local` gets **no Google variables at all** — Supabase handles the exchange.
- Only the **anon key** is public.

### VERIFY
1. `npm run dev` → open `http://localhost:3000/sign-in`.
2. Click **Continue with Google**.
3. Pick your Google account → approve.
4. Expected: you land back on `/home` signed in.
5. Supabase Dashboard → **Authentication → Users** → a new row with a Google provider.

If it fails with `redirect_uri_mismatch`, re-check the redirect URI exactly matches
`https://<project-ref>.supabase.co/auth/v1/callback`.

---

## 5. Email (Resend) — optional, transactional

### SERVICE
Resend — application approval / rejection notices, moderation outcomes, security events.

### WHY
Users must learn the outcome of a Poster Mode application even when offline.

### OPEN
`https://resend.com/`

### CLICK PATH — account
1. **Get Started** → sign up with GitHub or email.
2. Verify your email.

### CLICK PATH — domain (needed to send in production)
1. Left sidebar → **Domains** → **Add Domain**.
2. Enter a domain you own, e.g. `yourdomain.com`.
3. Resend shows DNS records. Add them **exactly** at your registrar's DNS page:

| Type | Host / Name | Value | TTL |
| --- | --- | --- | --- |
| TXT | `resend._domainkey` | `p=DKIM1; k=rsa; p=MIIBIjANBg…` (as given) | Auto/3600 |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:…` (as given) | Auto/3600 |
| MX | `@` (or the host shown) | `feedback-smtp.us-east-1.amazonses.com` (as given) | Auto/3600 |

> Copy the exact values Resend displays — they are account-specific. Where you add them is
> your domain registrar's **DNS / Zone** page (Cloudflare, GoDaddy, Namecheap, ns1…).
4. Return to Resend → **Verify** → status becomes **Verified**.

### CLICK PATH — API key
1. Left sidebar → **API Keys** → **Create API Key**.
2. Name: `Poster`
3. Permissions: **Sending Access** (full access not needed).
4. **Create** → copy the key **once**.

### WHERE TO PUT IT
```env
# .env.local — SERVER ONLY
RESEND_API_KEY=re_xxxxxxxx
EMAIL_FROM=Poster <notice@yourdomain.com>
EMAIL_FALLBACK_TO=you@example.com     # dev fallback recipient
```

### IMPORTANT
- `RESEND_API_KEY` is **SERVER ONLY**. Never expose to the browser.
- Free tier: 3,000 emails/month, 100/day. No card required to start.
- Sending from a **verified domain** is required for production. Until then you may send
  only to your own account's address (Resend's onboarding domain), which is fine for dev.
- If you skip email entirely, Poster degrades gracefully: application status is still shown
  in-app and in notifications.

### VERIFY
```bash
npm run dev
# POST /api/health includes "email": "configured" | "not-configured"
curl http://localhost:3000/api/health
```
Then approve/reject a Poster Mode application from `/admin` and confirm the email arrives.

---

## 6. Maps & geocoding — no key, no bill

### SERVICE
- **Tiles**: OpenStreetMap raster tiles (free, no key).
- **Geocoding**: Nominatim (`nominatim.openstreetmap.org`) — free, no key.
- **Library**: Leaflet.

### WHY
Poster must not silently introduce a paid map provider. OSM gives adequate quality for a
hyperlocal notice board with zero billing risk.

### CLICK PATH
None. Nothing to create. Poster reads `NEXT_PUBLIC_MAP_TILE_URL` and calls Nominatim with a
polite 1 request/second debounce and a proper `referer`.

### LIMITS — read this
- **OSM tile usage policy**: tiles are for moderate traffic. For real production traffic
  consider a free tier from MapTiler/Cloudflare MapLibre or self-hosted tiles. Poster's
  `NEXT_PUBLIC_MAP_TILE_URL` makes swapping a one-line change.
- **Nominatim**: strict fair-use — max 1 request/second, no bulk geocoding. Poster
  debounces and caches results client-side. For heavy production search, switch to
  Nominatim's self-host or a paid geocoder.
- **No card verification. No surprise billing.**

### VERIFY
Open `/map` → pan → use **Search location** → type `Thamel, Kathmandu` → a result appears.
Click **Use my location** (allow the prompt) → the map centers on you.

---

## 7. Seed development data

### SERVICE
Your own SQL Editor (or `npm run db:seed` if you add a service-role path).

### WHY
Realistic notices for Kathmandu, Lalitpur, Bhaktapur, Pokhara, Bharatpur, Biratnagar,
Butwal, Dharan — so the UI can be judged with real content.

### CLICK PATH
1. Supabase Dashboard → **SQL Editor** → **New query**.
2. Paste the contents of `supabase/seed.sql` → **Run**.

### VERIFY
`/explore` shows many varied Nepali notices with images, categories and map pins.

---

## 8. Local connection smoke test

```bash
npm install
cp .env.example .env.local   # fill Supabase values (step 1)
npm run dev
```
Open `http://localhost:3000/api/health` → all checks `"ok"`.

---

## 9. Deployment (Vercel)

### SERVICE
Vercel.

### CLICK PATH
1. Open `https://vercel.com/` → **Sign up with GitHub**.
2. **Add New… → Project** → import the Poster repository.
3. Framework preset: **Next.js** (auto-detected). No build-setting changes needed.
4. **Environment Variables** → add every variable from `.env.local`:
   - all `NEXT_PUBLIC_*` (public)
   - `SUPABASE_SERVICE_ROLE_KEY` (secret)
   - `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_FALLBACK_TO`, `VIEW_HASH_SECRET` (secrets)
5. **Deploy** → wait → open the printed URL, e.g. `https://poster-xxxx.vercel.app`.

### AFTER DEPLOY — update callbacks
1. **Google Cloud Console → Credentials → your OAuth client**:
   - Authorized JavaScript origins: add `https://poster-xxxx.vercel.app`
   - (redirect URI already points at Supabase, no change)
2. **Supabase Dashboard → Authentication → URL Configuration**:
   - Site URL: `https://poster-xxxx.vercel.app`
   - Redirect URLs: add `https://poster-xxxx.vercel.app/**`
3. `.env.local`/Vercel: `NEXT_PUBLIC_SITE_URL=https://poster-xxxx.vercel.app`

### VERIFY (production)
- Sign in with Google → returns to `/home`
- Realtime: two browser tabs, send a chat message → instant delivery
- Storage: create a poster with an image → image renders
- Map: markers appear, geocoding works
- Email: trigger an application decision → email arrives
- `/api/health` → all ok

---

## 10. Custom domain (optional, later)

1. Buy a domain at any registrar (Namecheap, GoDaddy, Cloudflare Registrar, ns1…).
2. Vercel → your project → **Settings → Domains** → **Add** → enter the domain.
3. Vercel prints DNS records. At your registrar's **DNS** page add exactly what Vercel shows,
   typically:

   | Type | Name | Value |
   | --- | --- | --- |
   | A | `@` | `76.76.21.21` |
   | CNAME | `www` | `cname.vercel-dns.com` |

4. Wait for propagation → Vercel shows **Valid** → SSL is issued automatically.
5. Update `NEXT_PUBLIC_SITE_URL` on Vercel to `https://yourdomain.com`.
6. Google Cloud → OAuth client → add `https://yourdomain.com` to Authorized JavaScript origins.
7. Supabase → Authentication → URL Configuration → Site URL + Redirect URLs → add the new domain.
8. Re-deploy.

---

## Cost summary (be honest about it)

| Service | Free tier | When you'd pay |
| --- | --- | --- |
| Supabase | 500 MB DB, 1 GB storage, 50k MAU, 2 GB egress/mo | Growth past limits (usually paid tier required for daily backups + more projects) |
| OpenStreetMap tiles | Fair-use | High traffic → switch tile provider (one env var) |
| Nominatim | Fair-use, 1 req/s | Heavy geocoding → self-host or paid |
| Resend | 3,000 emails/mo, 100/day | Beyond that |
| Vercel | Hobby: non-commercial | Commercial use → Pro ($20/user/mo) |
| Google OAuth | Free, unlimited | Never |

No payment gateway, no ad billing, no subscription logic exists in Poster.
