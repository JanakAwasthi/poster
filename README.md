# Poster — पोस्टर

**Your local community, in one place.**

Poster is a production-ready social + hyperlocal notice platform for Nepal. People publish
photo-based notices (jobs, rooms, lost & found, emergency, local government notices...) pinned
to a real location, and their neighbourhood discovers them on a feed, a map, and in chat.

---

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | **Next.js 16** (App Router, React 19, TypeScript) | Server rendering, routing, API routes, SEO |
| Styling | **Tailwind CSS v4** + CSS design tokens | Fast, consistent design system, first-class dark mode |
| Animation | **Framer Motion** | Purposeful motion, `prefers-reduced-motion` support |
| Icons | **lucide-react** | Consistent, tree-shakeable |
| Forms | **react-hook-form + zod** | Client & server validation |
| Backend | **Supabase** — Postgres, Auth, Google OAuth, Storage, Realtime, RLS | One service replaces five |
| Maps | **Leaflet + OpenStreetMap** (raster tiles) + **Nominatim** geocoding | Free, no API key, no billing surprise |
| Email | **Resend** (optional, transactional only) | Simple, free tier, Poster-specific key |
| Jobs | **pg_cron** inside Supabase | Expiration/archival without a separate server |
| Deploy | **Vercel** (or any Node host) | Zero-config Next.js |

No payments. No ads. No competing backend. Minimum external surface.

---

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill values (see SETUP.md)
npm run dev                  # http://localhost:3000
```

Full external configuration (Supabase, Google OAuth, maps, email, deploy) is in
**[SETUP.md](./SETUP.md)** with exact click paths. Track progress in
**[SETUP_CHECKLIST.md](./SETUP_CHECKLIST.md)**.

---

## Documentation

| File | Contents |
| --- | --- |
| [SETUP.md](./SETUP.md) | Every external service, step by step |
| [SETUP_CHECKLIST.md](./SETUP_CHECKLIST.md) | Live progress tracker |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System design, folders, realtime, maps, jobs |
| [DATABASE.md](./DATABASE.md) | Entities, relations, indexes, migrations |
| [SECURITY.md](./SECURITY.md) | RLS, auth, uploads, secrets, threat model |

---

## Product at a glance

**Logged out** — a distinct landing experience: explore public notices, open the map, sign in
with Google, or apply to become a Poster. Registration is only demanded for protected actions.

**Normal user** — browse, search, explore, like, save, comment, reply, share, report, message,
call, WhatsApp, manage profile & settings. Cannot publish.

**Poster (contributor)** — applies via **Poster Mode**, gets approved, then publishes through a
7-step composer with image upload, category, tags, contact, map location, location privacy and
expiration. Sees a Creator Studio with *real* analytics.

**Moderator / admin** — reviews reports with weighted scoring (never `5 flags = delete`),
inspects history, hides/restores/removes posters, suspends users, approves Poster Mode
applications, manages categories. Every action lands in an immutable audit log.

**Signature visual** — a digital street-pole / community-wall hero showing real posters with
subtle pseudo-3D depth. Light on mobile. Performance beats spectacle.

---

## Scripts

```bash
npm run dev          # development server
npm run build        # production build
npm run start        # serve production build
npm run lint         # eslint
npm run typecheck    # tsc --noEmit
npm run test         # vitest
npm run db:types     # regenerate src/lib/supabase/database.types.ts
```

---

## Environment variables

Never commit secrets. `.env.local` is git-ignored. See `.env.example` for the full documented
list (PUBLIC vs SERVER ONLY).
