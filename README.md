# LifeChurch Hub — Global Church Management Platform

A production-grade web platform for managing members, attendance, leadership, and growth analytics across **multiple church campuses worldwide** — from a single unified system.

Built with **Next.js (App Router) + TypeScript + Tailwind**, a **Postgres-compatible** data layer, role-based access control, offline-ready PWA support, and a beautiful, calm UI designed for church leadership.

---

## ✨ What's inside

| Capability | Description |
|---|---|
| **Member directory** | 1,455 real members imported with photos, QR codes, and full profiles. Fast search + filters (campus, leader, status). |
| **Member profiles** | Photo, QR code, contact details, church & network leader, ministries, attendance timeline. |
| **Global dashboard** | Total members/campuses/countries, attendance today/week/month, live check-ins, growth trends, top campuses. |
| **Campus dashboard** | Scoped analytics for a single church (role-aware). |
| **Campuses** | Org hierarchy: Country → Province → City → Church (61 campuses, 3 countries). |
| **Gate Keeper** | Full-screen QR scanner with camera scan + manual lookup, live check-in panel, audible confirmation, green/yellow/red states. |
| **One-attendance-per-day rule** | Every scan is logged for audit; only the first scan per day counts toward summaries. |
| **Events & services** | Per-campus weekly schedules (no hardcoded events). |
| **Leadership network** | 62 network leaders with disciple counts. |
| **Audit log** | Tamper-evident record of significant actions. |
| **RBAC** | 7 roles: Super Admin, Data Admin, Senior Pastor, Campus Admin, Network Leader, Gate Keeper, Member. |
| **PWA** | Installable, light/dark mode, responsive, mobile-friendly. |
| **Offline Gate Keeper** ⚡ | Scans resolve against an **AES-GCM encrypted** local cache (IndexedDB). Check-ins queue in an encrypted outbox and **auto-sync** when back online. Idempotent pushes prevent duplicate records. |
| **Self-registration + approval** | Public registration form with **intelligent network-leader autocomplete** (no free-text). **Duplicate detection** scores submissions by name/email/mobile/birthday. Admins **approve / reject / merge**, which auto-creates the member + generates a QR code. |

> The platform runs **locally on SQLite** and is architected to flip to **Supabase + Vercel** by changing configuration — not code.

---

## 🚀 Quick start

### Prerequisites
- **Node.js 20+** (built and tested on Node 24)
- npm 10+

### 1. Install dependencies
```bash
cd church-platform
npm install
```

### 2. Import your data
The import script loads the CSV, matches the photo + QR folders to members by name, decodes the real QR payloads, builds the org hierarchy, and seeds roles + demo accounts.

> Point `CHURCH_DATA_DIR` (in `.env.local`) at your DataHub folder. Default path is already set.

```bash
npm run import
```

You should see:
```
✓ Import complete.
  Members: 1455   Churches: 61   Countries: 3
  Members w/ photo: 1451 (99.7%)   Members w/ QR: 1455 (100%)
```

### 3. Run the app
```bash
npm run dev
# → http://localhost:3000
```

### 4. Sign in
All demo accounts share the password **`church123`**:

| Email | Role |
|---|---|
| `admin@lifechurch.org` | Super Admin (full access) |
| `pastor@lifechurch.org` | Senior Pastor (global dashboards) |
| `data@lifechurch.org` | Data Admin |
| `campus@lifechurch.org` | Campus Admin (one church) |
| `leader@lifechurch.org` | Network Leader |
| `gate@lifechurch.org` | Gate Keeper (QR scanning) |
| `member@lifechurch.org` | Member |

The sign-in page has one-click buttons to fill each demo account.

---

## 🏗️ Architecture

```
src/
├─ app/
│  ├─ (app)/                 # Authenticated route group (layout gate)
│  │  ├─ dashboard/          # Global + church-scoped dashboards
│  │  ├─ members/            # Directory + [id] profile
│  │  ├─ campuses/           # Hierarchy + [id] detail
│  │  ├─ gate/               # Gate Keeper (offline-first scanner)
│  │  ├─ events/             # Service schedules + recent activity
│  │  ├─ registrations/      # Admin approval workflow
│  │  ├─ leadership/         # Network leaders & disciples
│  │  ├─ audit/              # Audit log
│  │  └─ settings/           # System config & RBAC
│  ├─ api/
│  │  ├─ auth/               # sign-in, sign-out
│  │  ├─ members/            # search (scoped) + [id]/qr (on-demand QR PNG)
│  │  ├─ attendance/         # check-in, recent feed
│  │  ├─ sync/               # manifest, roster, push (offline Gate Keeper)
│  │  ├─ registrations/      # submit (public), list, review
│  │  └─ leaders/search      # autocomplete (public)
│  ├─ register/              # Public self-registration form
│  └─ sign-in/               # Public sign-in
├─ lib/
│  ├─ db/
│  │  ├─ schema.ts           # DDL (mirrors Postgres 1:1)
│  │  ├─ repo.ts             # ★ Repository layer (the ONLY place with SQL)
│  │  └─ index.ts            # Connection
│  ├─ auth/                  # session (JWT), rbac (capabilities)
│  ├─ registrations-repo.ts  # Submit + duplicate detection + approve/merge
│  ├─ sync-repo.ts           # Roster manifest + idempotent offline push
│  └─ types.ts               # Shared domain types
├─ lib/offline/              # Client-side offline Gate Keeper
│  ├─ store.ts               # Encrypted IndexedDB (AES-GCM via PBKDF2)
│  └─ sync-engine.ts         # Roster cache, resolution, outbox orchestration
└─ components/               # UI primitives + feature components
```

### Offline Gate Keeper (Phase 2) — how it works
- On opening the Gate, the client pulls a **versioned roster** for its church and stores it **encrypted** in IndexedDB (key derived from a per-device secret + sync token via PBKDF2 → AES-GCM).
- Scans resolve against the **local cache** instantly — works fully offline.
- Online scans POST immediately; offline scans **queue in an encrypted outbox** and auto-push when connectivity returns.
- Each queued check-in has a unique `client_id`; the server de-duplicates on push, so **re-uploads never create duplicate records**.
- The one-attendance-per-day rule is enforced both locally (within the offline session) and authoritatively on push.
- Signing out **purges** the device cache so shared devices don't leak data.

### Registration workflow (Phase 3) — how it works
- Public `/register` form with **intelligent network-leader autocomplete** (search-while-typing, no free-text entry).
- On submit, **duplicate detection** scores the candidate against existing members by name similarity, email, mobile, and birthday. Score + reasons are stored.
- Admins review in `/registrations` and can **Approve** (creates the member + generates a member code + QR payload), **Reject**, or **Merge** into the flagged duplicate.
- Approved members get a QR image generated on demand at `/api/members/[id]/qr`.

### Why it's swappable to Supabase
All data access goes through **`src/lib/db/repo.ts`**. To migrate:
1. Create the same tables in Supabase (the schema in `schema.ts` is Postgres-ready).
2. Replace the function *bodies* in `repo.ts` with Supabase client calls.
3. The **signatures, return types, and all UI code stay identical.**

### Attendance rule (the important one)
- **`attendance_logs`** stores *every* scan (audit-grade).
- **`attendance_summaries`** stores *one row per member per day*.
- The check-in endpoint (`api/attendance/check-in`) returns:
  - `accepted` — first scan today (green)
  - `already_counted` — subsequent scan same day (yellow), logged but not counted
  - `invalid` — unrecognized QR (red)

### QR codes
Your existing physical QR codes encode a URL with a `UserID` parameter
(`...?UserID=...`). The import **decodes the real payload** from each QR image
and stores it. Scanning resolves via `legacy_user_id`, so your current QR cards
work without re-issuing.

---

## 🔒 Security

- Passwords hashed with **bcrypt**
- **JWT sessions** in httpOnly, same-site cookies
- **RBAC** enforced on every route (server-side) and API endpoint
- Parameterized SQL (no injection)
- Role scoping: church admins see only their campus; network leaders see their disciples

> For production, add Row Level Security (RLS) policies in Supabase that mirror the RBAC rules in `src/lib/auth/rbac.ts`.

---

## ☁️ Production deployment (Supabase + Vercel)

The local SQLite build is intentionally shaped to match production. To deploy:

1. **Create a Supabase project** → get the URL, anon key, and service-role key.
2. **Run the schema**: adapt `src/lib/db/schema.ts` into a Supabase SQL migration
   (change `TEXT` UUIDs to native `uuid DEFAULT gen_random_uuid()`, add RLS policies).
3. **Swap the repository layer**: replace SQLite calls in `repo.ts` with the
   Supabase JS client using the same function signatures.
4. **Upload media**: move `/public/static/photos` and `/static/qr` to Supabase
   Storage buckets; update the URL prefix.
5. **Set env vars on Vercel** (from `.env.example`):
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   SESSION_SECRET=<strong random value>
   ```
6. **Deploy**: `vercel` (or connect the repo in the Vercel dashboard).

---

## 🗺️ Roadmap

The architecture is modular so these slot in without refactor:

- ~~**Phase 2** — Offline-first Gate Keeper: encrypted local cache, scan while offline, auto-sync.~~ ✅ Done
- ~~**Phase 3** — Self-registration + duplicate-detection approval workflow (approve / reject / merge).~~ ✅ Done
- **Phase 4** *(next)* — Google OAuth + Email/Mobile OTP; full Supabase + Vercel production deploy. This is the prerequisite for going live across 60+ campuses.
- **Phase 5** — Giving & tithes, discipleship tracking, baptism records, volunteer scheduling, SMS/push notifications, AI insights.

---

## 📜 Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run import` | Import/re-import the DataHub CSV + photos + QR (idempotent) |
| `npm run lint` | Lint |

---

*Built for LifeChurch. Designed for clarity, trust, and long-term maintainability.*
