# CRM Portal

Lead, appointment, follow-up and client management for an appointment-based sales team.
Built with **Next.js 16 (App Router) + MongoDB (Mongoose) + Tailwind CSS**, using only free tools and no host-specific APIs, so it runs on Vercel today and AWS later without code changes.

Design docs: [Technical Design](docs/CRM-Technical-Design.md) · [Application Flows](docs/CRM-Application-Flows.md) · [Feature List](docs/CRM-Feature-List.md)

---

## Quick start

Requirements: Node.js 20.9+ and a MongoDB database (Atlas free tier, or local).

```bash
npm install
cp .env.example .env.local        # then edit MONGODB_URI, SESSION_SECRET, CRON_SECRET
npm run seed                      # creates the Admin, default lists and (optionally) demo data
npm run dev                       # http://localhost:3000
```

**Database options**

| Option | `MONGODB_URI` |
| --- | --- |
| MongoDB Atlas (free M0) | `mongodb+srv://USER:PASS@cluster.xxxxx.mongodb.net/crm` |
| Local, no install: `npm run db:local` | `mongodb://127.0.0.1:27017/crm?replicaSet=rs0` |

`npm run db:local` downloads MongoDB on first run and keeps data in `./.data`. On Windows it needs the
[Microsoft Visual C++ Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) (`winget install Microsoft.VCRedist.2015+.x64`).

**Logins after `npm run seed`**

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@crm.local` (or `SEED_ADMIN_EMAIL`) | `Admin@12345` (or `SEED_ADMIN_PASSWORD`) |
| Manager / BDR / Telecaller / HR (demo) | `manager@crm.local`, `bdr1@crm.local`, `telecaller1@crm.local`, `hr@crm.local` | `Demo@12345` |

Change these passwords before going live.

---

## Project structure

```
src/
  app/
    (app)/…            Signed-in pages (dashboard, leads, follow-ups, …). Server components that call services.
    api/…              REST API. Every route is a 3-line wrapper: route() → service function.
    login/             Sign-in page
  services/            ALL business logic. One file per module (lead, assignment, followup, appointment,
                       client, report, dashboard, import, reminder, user, settings, audit, activity, notification).
  models/              Mongoose schemas, one per collection (see Technical Design §5).
  lib/                 Shared plumbing: db, auth/session, permissions, API wrapper, validation, dates, excel.
  components/
    ui/                Generic UI (Button, Card, DataTable, Modal, Chart, Badge).
    forms/             One <Form> renderer + field definitions for every form + <ActionButton> dialog + <FilterBar>.
    crm/               CRM-specific pieces reused across pages (Timeline, row actions).
    layout/            Sidebar, top bar, notification bell.
  proxy.ts             Redirects signed-out users to /login (Next 16's replacement for middleware).
  instrumentation.ts   Optional in-process reminder scheduler.
scripts/               seed.ts, local-db.ts
```

### How a request flows

```
Page (server component) ──► service ──► Mongoose model ──► MongoDB
Form / button (client)  ──► /api route ──► route() wrapper ──► service ──► …
```

* **Services are the single source of business rules.** Pages and API routes both call them, so rules are never duplicated.
* `route()` in [src/lib/api.ts](src/lib/api.ts) connects to the DB, checks the session and role permission, and turns errors into `{ error: { code, message, fields } }`.
* **Record-level access** (Manager → team, BDR → assigned, Telecaller → own) is applied in every query by [src/services/scope.ts](src/services/scope.ts).
* **Every fixed list** (roles, statuses, types) lives once in [src/lib/constants.ts](src/lib/constants.ts) and feeds models, validation, filters and badges.
* **Permissions** are a single matrix in [src/lib/permissions.ts](src/lib/permissions.ts), used by both the API and the UI.

### Adding a feature (example: a new lead field)

1. Add it to the schema in `src/models/Lead.ts`.
2. Add it to `leadFields` validation in `src/services/lead.service.ts`.
3. Add it to `leadFields()` in `src/components/forms/definitions.ts` — the add/edit forms pick it up.
4. Show it on the lead page if needed.

---

## Reminders (background job)

Reminders for appointments and follow-ups, "missed" marking and manager digests run in
[src/services/reminder.service.ts](src/services/reminder.service.ts). `REMINDER_MODE` picks the trigger
(see [src/services/jobs.service.ts](src/services/jobs.service.ts)):

| Mode | Use when | How it runs |
| --- | --- | --- |
| `poll` (default) | Free plans (Vercel Hobby), no scheduler | The bell's 60 s check runs the job in the background when it is due. Runs only while someone has the app open. |
| `cron` | Vercel Pro, AWS, or any free external cron | A scheduler calls `/api/cron/reminders` every 5 min with `Authorization: Bearer $CRON_SECRET`. |
| `internal` | One always-on server (local dev, EC2, Docker) | Timer inside the server process. Falls back to `poll` on Vercel/Lambda. |
| `off` | Testing | Only manual calls to `/api/cron/reminders`. |

A database lock (`jobruns` collection) stops two servers or requests from running the job at once, and every
notification has a dedupe key, so running it twice is harmless. `vercel.json` adds one daily Vercel Cron call
(09:00 IST, the most Hobby allows) as a backup for days when nobody opens the app.
`GET /api/cron/reminders?status=1` (with the secret) shows the last run.

---

## Deployment

**Vercel (now):** import the repo, set the env vars from `.env.example` (`REMINDER_MODE=poll` on Hobby, or `cron` with a 5-minute scheduler), and use MongoDB Atlas. Note: Vercel Hobby is for non-commercial use.

**AWS (later):** `docker build -t crm .` — the image uses Next's standalone output and exposes port 3000 with a `/api/health` check. Run it on App Runner, ECS Fargate or EC2; keep MongoDB on Atlas (or DocumentDB-compatible replica set); store secrets in Secrets Manager / SSM; schedule the reminder call with EventBridge.

**Scaling notes:** the app is stateless (JWT cookie sessions, login rate-limit stored in MongoDB), so you can run several instances behind a load balancer. All list queries are paginated and backed by indexes.

**Backups:** Atlas paid tiers snapshot automatically. On the free tier run `mongodump --uri "$MONGODB_URI" --gzip --archive=crm-$(date +%F).gz` daily and copy it to cloud storage; restore with `mongorestore --gzip --archive=…`.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` | TypeScript check |
| `npm run seed` | First-time data (safe to re-run) |
| `npm run db:local` | Local MongoDB replica set on port 27017 |
