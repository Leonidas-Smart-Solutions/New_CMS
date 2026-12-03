# CRM Portal — Technical Design & Database Design

**Version:** 1.0 · **Date:** 2026-11-27 · **Source:** CRM Requirement Document.pdf

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architecture](#2-architecture)
3. [Roles and Permissions](#3-roles-and-permissions)
4. [Database Design](#4-database-design)
5. [Collection Schemas](#5-collection-schemas)
6. [Status Models and Workflows](#6-status-models-and-workflows)
7. [API Endpoints](#7-api-endpoints)
8. [Notifications, Reports, Import/Export, Non-Functional](#8-notifications-reports-importexport-non-functional)
9. [Delivery Plan](#9-delivery-plan)

---

## 1. Overview

We will build a single Next.js web app backed by MongoDB, using only free tools, covering all 8 modules in the CRM Requirement Document. It replaces Excel tracking with one system that follows a lead from first call to signed client.

**Scope:** Dashboard, Leads, Lead Assignment, Follow-ups, Appointments, Clients, Activity Tracking, Reports, plus Notifications, Employee Management and Settings.

### 1.1 Technology stack

| Layer | Tool | Why | Cost |
| --- | --- | --- | --- |
| Framework | Next.js 15 (App Router, TypeScript) | UI and API in one project, server-side rendering | Free |
| Database | MongoDB (Atlas M0 or Community Server) | Flexible documents, free 512 MB cloud tier | Free |
| ODM | Mongoose | Schemas, validation, indexes | Free |
| Auth | Auth.js (NextAuth v5), credentials login, bcrypt | Session handling, role in token | Free |
| UI | Tailwind CSS + shadcn/ui | Responsive, accessible components | Free |
| Forms & validation | React Hook Form + Zod | Same rules on client and server | Free |
| Tables | TanStack Table | Sorting, filtering, pagination | Free |
| Charts | Recharts | Dashboard and report charts | Free |
| Excel/CSV | SheetJS (xlsx) | Lead import, report export | Free |
| Hosting | Vercel Hobby + Atlas M0 (demo); Render/Railway or a VPS (company use) | Vercel Hobby is non-commercial only | Free to low |

### 1.2 Assumptions for gaps in the requirement doc

- Roles are **Admin, Manager, BDR, Telecaller**. "Manager/TL" and "Sales Manager" are the same role.
- Each BDR and Telecaller belongs to one **Team**; each team has one Manager.
- Visibility: Admin sees everything; Manager sees their team; BDR sees leads assigned to them; Telecaller sees leads they created.
- A **Lost Reason** (required when status is Lost) and an optional **Deal Value** (for sales reports) are added to leads.
- Lead Sources, Industries, Services and Lost Reasons are editable lists in **Settings**.
- Follow-up Status values: Pending, Completed, Missed, Cancelled.
- Lead status can move to any status (no forced order), except Converted and Lost which need extra data. Every change is logged.
- Appointments and follow-ups link to the lead record; company and contact are copied at booking time for display.
- Converting a lead creates a Client record and marks the lead Converted (the lead is kept for history, not deleted).
- Duplicate check: the same phone number or email cannot exist on two active leads.
- Notifications are in-app only for now (bell icon + dashboard). Email/WhatsApp can be added later.

---

## 2. Architecture

One Next.js app serves the pages and a REST API under `/api`. Every API route checks the session, then the role, then whether the record is in the user's scope, before touching MongoDB.

```mermaid
flowchart LR
    B[Browser<br/>React UI] -->|HTTPS| M[Next.js Middleware<br/>session check]
    M --> P[Pages<br/>Server Components]
    M --> A[API Route Handlers<br/>/api/*]
    A --> G[Permission + Scope<br/>helpers]
    G --> S[Services<br/>lead, assignment, followup...]
    S --> DB[(MongoDB)]
    S --> L[Activity / Audit /<br/>Notification writers]
    L --> DB
    C[Cron every 5 min] -->|/api/cron/reminders| A
```

### 2.1 Request path

1. The browser calls a page or `/api/...` route.
2. Next.js middleware rejects requests without a valid session (redirects to `/login`).
3. The route handler loads the user's role and team from the session.
4. A permission helper `can(user, action, resource)` checks the role matrix (section 3).
5. A scope helper adds a filter to every query (e.g. `assignedTo = user._id` for BDRs).
6. Zod validates the input; Mongoose writes to MongoDB.
7. The service layer writes the Activity entry, Audit log entry and any Notification in the same request.

### 2.2 Folder layout

```
src/
  app/
    (auth)/login/            login page
    (crm)/dashboard/         Module 1
    (crm)/leads/             Module 2 (list, [id], new, import)
    (crm)/assignment/        Module 3
    (crm)/follow-ups/        Module 4
    (crm)/appointments/      Module 5
    (crm)/clients/           Module 6
    (crm)/reports/           Module 8
    (crm)/employees/         Employee Management
    (crm)/settings/          Settings
    api/                     route handlers mirroring the pages
  models/                    Mongoose schemas (section 5)
  services/                  business logic: leadService, assignmentService ...
  lib/                       db connection, auth, permissions, scope, validators
  components/                shared UI (tables, forms, charts, badges)
scripts/seed.ts              demo users and sample data
```

### 2.3 Conventions

- **Auth:** email + password, bcrypt hashes (cost 12), JWT session in an httpOnly cookie, 8-hour expiry. Inactive users cannot log in.
- **API style:** REST, JSON. Lists accept `page`, `limit`, `sort`, `q` and filter params, and return `{ data, total, page, limit }`.
- **Errors:** `{ error: { code, message, fields? } }` with 400 / 401 / 403 / 404 / 409 (duplicate) / 500.
- **Readable IDs:** generated from a counter collection: `LD-000123`, `AP-000045`, `CL-000012`, `FU-000210`, `EMP-0007`.
- **Soft delete:** records get `isDeleted: true`, never removed, so history stays complete.
- **Timestamps:** every collection has `createdAt` and `updatedAt`; stored in UTC, shown in IST (Asia/Kolkata, configurable in Settings).

---

## 3. Roles and Permissions

Admin can do everything; the other three roles are limited both by action and by which records they can see. **Own** = assigned to or created by the user; **Team** = records of users in the manager's team.

| Module / action | Admin | Manager | BDR | Telecaller |
| --- | --- | --- | --- | --- |
| Dashboard | All data | Team data | Own data | Own data |
| Leads: view | All | Team | Assigned to me | Created by me |
| Leads: create | Yes | Yes | Yes | Yes |
| Leads: edit details | All | Team | Assigned to me | Created by me, until assigned |
| Leads: change status | All | Team | Assigned to me | Created by me (up to Appointment Booked) |
| Leads: import CSV/Excel | Yes | Yes | No | No |
| Leads: delete (soft) | Yes | No | No | No |
| Assign / reassign leads | All | Within team | No | No |
| Follow-ups | All | Team | Own | Own |
| Appointments: book | Yes | Yes | Yes | Yes |
| Appointments: update outcome | All | Team | Assigned to me | No |
| Convert lead to client | Yes | Team | Assigned to me | No |
| Clients: view / edit | All | Team | Own (account manager) | No |
| Activity history | All | Team | Own records | Own records |
| Reports and export | All | Team | No | No |
| Employee Management | Full | View team | No | No |
| Settings | Full | No | No | No |
| Audit log | View | No | No | No |

Enforcement happens in two places: the API always checks (section 2.1, steps 4–5), and the UI hides menu items and buttons the user cannot use.

---

## 4. Database Design

MongoDB with **13 collections**. Core business data lives in `leads`; everything else either describes people (`users`, `teams`), hangs off a lead (`assignments`, `followups`, `appointments`, `activities`, `clients`), or supports the system (`notifications`, `settings`, `counters`, `auditlogs`, `importjobs`).

### 4.1 Collections overview

| # | Collection | Purpose | Module |
| --- | --- | --- | --- |
| 1 | `users` | Employees, login, role | Employee Management, Auth |
| 2 | `teams` | Groups of BDRs/Telecallers under a Manager | Employee Management |
| 3 | `leads` | Prospects and their pipeline status | Leads (Module 2) |
| 4 | `assignments` | History of who a lead was assigned to | Lead Assignment (Module 3) |
| 5 | `followups` | Scheduled calls/emails/meetings | Follow-ups (Module 4) |
| 6 | `appointments` | Meetings booked by telecallers, held by BDRs | Appointments (Module 5) |
| 7 | `clients` | Converted leads | Clients (Module 6) |
| 8 | `activities` | Full interaction timeline per lead/client | Activity Tracking (Module 7) |
| 9 | `notifications` | In-app alerts per user | Notifications |
| 10 | `settings` | Lookup lists and config | Settings |
| 11 | `counters` | Sequences for readable IDs | System |
| 12 | `auditlogs` | Modification log of every change | Non-functional |
| 13 | `importjobs` | Excel/CSV import results | Leads import |

### 4.2 Entity relationship diagram

```mermaid
erDiagram
    TEAMS ||--o{ USERS : "has members"
    USERS ||--o| TEAMS : "manages"
    USERS ||--o{ LEADS : "creates (telecaller)"
    USERS ||--o{ LEADS : "assigned to (BDR)"
    LEADS ||--o{ ASSIGNMENTS : "assignment history"
    LEADS ||--o{ FOLLOWUPS : "has"
    LEADS ||--o{ APPOINTMENTS : "has"
    LEADS ||--o{ ACTIVITIES : "timeline"
    LEADS ||--o| CLIENTS : "converts to"
    CLIENTS ||--o{ ACTIVITIES : "timeline"
    USERS ||--o{ FOLLOWUPS : "owns"
    USERS ||--o{ APPOINTMENTS : "assigned BDR / booked by"
    USERS ||--o{ CLIENTS : "account manager"
    USERS ||--o{ ACTIVITIES : "performed by"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ AUDITLOGS : "made change"
    USERS ||--o{ IMPORTJOBS : "uploaded"

    USERS {
        ObjectId _id
        string employeeCode
        string email
        string role
        ObjectId team
        bool isActive
    }
    TEAMS {
        ObjectId _id
        string name
        ObjectId manager
    }
    LEADS {
        ObjectId _id
        string leadCode
        string companyName
        string phone
        string status
        ObjectId assignedTo
        ObjectId team
        ObjectId client
    }
    ASSIGNMENTS {
        ObjectId lead
        ObjectId fromUser
        ObjectId toUser
        date assignedAt
    }
    FOLLOWUPS {
        ObjectId lead
        ObjectId assignedTo
        date dueAt
        string type
        string status
    }
    APPOINTMENTS {
        ObjectId lead
        ObjectId assignedBdr
        date scheduledAt
        string mode
        string status
    }
    CLIENTS {
        string clientCode
        ObjectId lead
        ObjectId accountManager
        string status
    }
    ACTIVITIES {
        string entityType
        ObjectId lead
        string type
        ObjectId user
        date occurredAt
    }
    NOTIFICATIONS {
        ObjectId user
        string type
        bool isRead
    }
    AUDITLOGS {
        ObjectId user
        string action
        string collection
        ObjectId documentId
    }
    IMPORTJOBS {
        ObjectId uploadedBy
        int inserted
        int duplicates
    }
```

### 4.3 Design decisions

- **References, not embedding,** for follow-ups, appointments, activities and assignments: they grow without limit and are queried on their own (today's follow-ups, a BDR's calendar).
- **Small copies (denormalisation)** where reads dominate: `leads.team` (manager scope filter), `leads.nextFollowUpAt` (lead list sorting), `appointments.companyName/contactPerson` (calendar view without a join).
- **Embedded array** only for `appointments.rescheduleHistory`, which is small and always read with its appointment.
- **Transactions** (requires a replica set — Atlas provides one; local installs run a single-node replica set) for conversion and bulk assignment, so the lead, client, history and activity stay consistent.
- **Partial unique indexes** on `leads.phone` / `leads.email` (only where `isDeleted: false`) enforce the duplicate rule at database level, not just in the UI.

---

## 5. Collection Schemas

Every collection also has `_id` (ObjectId), `createdAt`, `updatedAt`, `createdBy` and `isDeleted` unless noted. `Ref → X` means an ObjectId pointing at collection X.

### 5.1 users

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| employeeCode | String | Yes | Unique, e.g. EMP-0007 |
| name | String | Yes | |
| email | String | Yes | Unique, lowercase; login ID |
| phone | String | No | |
| passwordHash | String | Yes | bcrypt; never returned by API |
| role | Enum | Yes | `admin`, `manager`, `bdr`, `telecaller` |
| team | Ref → teams | No | Required for bdr and telecaller |
| designation | String | No | |
| isActive | Boolean | Yes | Default true; false blocks login |
| lastLoginAt | Date | No | |

**Indexes:** `email` unique · `employeeCode` unique · `{ role, team }`

### 5.2 teams

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | String | Yes | Unique |
| manager | Ref → users | Yes | User with role manager |
| description | String | No | |

### 5.3 leads

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| leadCode | String | Yes | Auto, `LD-000123`, unique |
| companyName | String | Yes | Text-indexed |
| contactPerson | String | Yes | Text-indexed ("Lead Name") |
| designation | String | No | |
| phone | String | Yes | Stored normalised (digits with country code) |
| email | String | No | Lowercase |
| industry | String | No | Value from settings list |
| website | String | No | |
| location | String | No | City / state |
| source | String | Yes | Value from settings list |
| status | Enum | Yes | 10 statuses, default `new` (section 6) |
| assignedTo | Ref → users | No | Current BDR |
| assignedAt | Date | No | |
| team | Ref → teams | No | Copied from assignee; used for manager scope |
| dealValue | Number | No | Added for sales reports (INR) |
| lostReason | String | When Lost | Value from settings list |
| lostNote | String | No | |
| nextFollowUpAt | Date | No | Cached from earliest pending follow-up |
| convertedAt | Date | No | |
| client | Ref → clients | No | Set on conversion |
| remarks | String | No | |
| createdBy | Ref → users | Yes | Telecaller who added it |

**Indexes:** `leadCode` unique · `phone` unique (partial: `isDeleted: false`) · `email` unique sparse (partial) · `{ status, assignedTo, createdAt }` · `{ team, status }` · `{ source, createdAt }` · text index on `companyName, contactPerson, email, phone`

### 5.4 assignments (assignment history)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| lead | Ref → leads | Yes | |
| fromUser | Ref → users | No | Empty on first assignment |
| toUser | Ref → users | Yes | |
| assignedBy | Ref → users | Yes | Admin or manager |
| assignedAt | Date | Yes | |
| reason | String | No | Required on reassignment |

**Indexes:** `{ lead, assignedAt }` · `{ toUser, assignedAt }`

### 5.5 followups

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| followUpCode | String | Yes | Auto, `FU-000210` |
| lead | Ref → leads | Yes | Lead name shown via lookup |
| assignedTo | Ref → users | Yes | |
| dueAt | Date | Yes | Date + time combined |
| type | Enum | Yes | `call`, `email`, `meeting` |
| notes | String | No | |
| status | Enum | Yes | `pending`, `completed`, `missed`, `cancelled` |
| outcome | String | No | Filled on completion |
| completedAt | Date | No | |
| reminderSent | Boolean | Yes | Default false |

**Indexes:** `{ assignedTo, status, dueAt }` (today / overdue lists) · `{ lead, dueAt }`

### 5.6 appointments

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| appointmentCode | String | Yes | Auto, `AP-000045` |
| lead | Ref → leads | Yes | |
| companyName | String | Yes | Copied from lead at booking |
| contactPerson | String | Yes | Copied from lead at booking |
| scheduledAt | Date | Yes | Date + time combined |
| durationMins | Number | No | Default 30 |
| assignedBdr | Ref → users | Yes | |
| bookedBy | Ref → users | Yes | Usually a telecaller |
| mode | Enum | Yes | `online`, `offline` |
| meetingLink | String | If online | |
| location | String | If offline | |
| status | Enum | Yes | `scheduled`, `confirmed`, `completed`, `rescheduled`, `cancelled`, `no_show` |
| remarks | String | No | Meeting outcome |
| rescheduleHistory | Array | No | `[{ from, to, by, at, reason }]` |

**Indexes:** `{ assignedBdr, scheduledAt }` · `{ status, scheduledAt }` · `{ lead }` · `{ bookedBy, createdAt }`

### 5.7 clients

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| clientCode | String | Yes | Auto, `CL-000012` |
| lead | Ref → leads | Yes | Source lead, unique |
| companyName | String | Yes | |
| contactPerson | String | Yes | |
| email | String | No | |
| phone | String | Yes | |
| industry | String | No | |
| address | String | No | |
| services | [String] | No | Values from settings list |
| agreementStartDate | Date | No | |
| contractValue | Number | No | INR |
| status | Enum | Yes | `active`, `inactive`, `on_hold`, `completed` |
| accountManager | Ref → users | Yes | Defaults to converting BDR |
| remarks | String | No | |

**Indexes:** `clientCode` unique · `lead` unique · `{ accountManager, status }`

### 5.8 activities (interaction history)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| entityType | Enum | Yes | `lead`, `client` |
| entityId | ObjectId | Yes | The lead or client |
| lead | Ref → leads | Yes | Kept on client activities too, so one timeline covers both |
| type | Enum | Yes | `call`, `email`, `meeting`, `appointment`, `note`, `status_change`, `follow_up`, `assignment` |
| description | String | Yes | |
| meta | Object | No | e.g. `{ from: "contacted", to: "interested" }`, call outcome |
| user | Ref → users | Yes | Employee who did it |
| occurredAt | Date | Yes | Date and time of the interaction |

**Indexes:** `{ lead, occurredAt: -1 }` · `{ user, occurredAt: -1 }` · `{ type, occurredAt }`

### 5.9 notifications

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| user | Ref → users | Yes | Recipient |
| type | Enum | Yes | `lead_assigned`, `lead_reassigned`, `appointment_upcoming`, `appointment_rescheduled`, `followup_due`, `followup_overdue` |
| title | String | Yes | |
| message | String | Yes | |
| link | String | No | e.g. `/leads/LD-000123` |
| isRead | Boolean | Yes | Default false |
| dedupeKey | String | No | Stops the same reminder being created twice |

**Indexes:** `{ user, isRead, createdAt: -1 }` · `dedupeKey` unique sparse · TTL on `createdAt` (90 days)

### 5.10 settings (lookup lists and config)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| key | String | Yes | Unique: `lead_sources`, `industries`, `services`, `lost_reasons`, `company_profile`, `reminder_rules` |
| values | [String] or Object | Yes | List items or config object |

Default reminder rules: appointment reminder 60 and 15 minutes before; follow-up reminder 30 minutes before and when overdue.

### 5.11 counters

| Field | Type | Notes |
| --- | --- | --- |
| _id | String | `lead`, `appointment`, `client`, `followup`, `employee` |
| seq | Number | Incremented atomically with `findOneAndUpdate($inc)` |

### 5.12 auditlogs (modification log)

| Field | Type | Notes |
| --- | --- | --- |
| user | Ref → users | Who made the change |
| action | Enum | `create`, `update`, `delete`, `login`, `export`, `import` |
| collection | String | e.g. `leads` |
| documentId | ObjectId | |
| changes | Object | `{ field: { from, to } }` |
| ip | String | |
| at | Date | |

**Indexes:** `{ collection, documentId, at: -1 }` · `{ user, at: -1 }`

### 5.13 importjobs

| Field | Type | Notes |
| --- | --- | --- |
| fileName | String | |
| uploadedBy | Ref → users | |
| totalRows / inserted / duplicates / failed | Number | Summary counts |
| errors | Array | `[{ row, field, message }]`, downloadable as CSV |
| status | Enum | `processing`, `completed`, `failed` |

### 5.14 Sample lead document

```json
{
  "_id": "6745f1c2a1b2c3d4e5f60001",
  "leadCode": "LD-000123",
  "companyName": "Acme Logistics Pvt Ltd",
  "contactPerson": "Ravi Kumar",
  "designation": "Operations Head",
  "phone": "919876543210",
  "email": "ravi@acmelogistics.in",
  "industry": "Logistics",
  "website": "https://acmelogistics.in",
  "location": "Chennai, TN",
  "source": "Cold Call",
  "status": "appointment_booked",
  "assignedTo": "6745f1c2a1b2c3d4e5f6aa01",
  "assignedAt": "2026-11-20T05:30:00Z",
  "team": "6745f1c2a1b2c3d4e5f6bb01",
  "dealValue": 250000,
  "nextFollowUpAt": "2026-11-29T06:00:00Z",
  "remarks": "Interested in quarterly plan",
  "createdBy": "6745f1c2a1b2c3d4e5f6aa07",
  "isDeleted": false,
  "createdAt": "2026-11-19T10:12:00Z",
  "updatedAt": "2026-11-22T08:40:00Z"
}
```

---

## 6. Status Models and Workflows

Status changes drive most automation: each one writes an Activity, and some create records or notifications automatically.

### 6.1 Lead lifecycle

```mermaid
stateDiagram-v2
    [*] --> New : Telecaller adds lead
    New --> Assigned : Admin/Manager assigns BDR
    Assigned --> Contacted : BDR calls/emails
    Contacted --> Interested
    Contacted --> FollowUpRequired
    Interested --> AppointmentBooked
    Interested --> FollowUpRequired
    FollowUpRequired --> Contacted
    AppointmentBooked --> ProposalShared : Meeting held
    ProposalShared --> Negotiation
    Negotiation --> Converted : Prospect agrees
    Contacted --> Lost
    Interested --> Lost
    AppointmentBooked --> Lost
    ProposalShared --> Lost
    Negotiation --> Lost : with reason
    Converted --> [*] : Client created
    Lost --> [*]
```

The diagram shows the usual path; the system allows moving to any status, except the rules below.

### 6.2 Lead statuses

| # | Status (`value`) | Set when | Automatic side effects |
| --- | --- | --- | --- |
| 1 | New (`new`) | Lead created or imported | Activity "Lead created" |
| 2 | Assigned (`assigned`) | Admin/manager assigns a BDR | Assignment record, notification to BDR |
| 3 | Contacted (`contacted`) | First call/email logged | Activity |
| 4 | Interested (`interested`) | Prospect shows interest | Prompt to book appointment or follow-up |
| 5 | Appointment Booked (`appointment_booked`) | Appointment created | Set automatically when an appointment is booked |
| 6 | Follow-up Required (`follow_up_required`) | Follow-up scheduled | Requires a follow-up date |
| 7 | Proposal Shared (`proposal_shared`) | Proposal sent | Optional deal value prompt |
| 8 | Negotiation (`negotiation`) | Discussing terms | |
| 9 | Converted (`converted`) | Prospect agrees | Requires client details; creates Client; cancels open follow-ups |
| 10 | Lost (`lost`) | Prospect declines | Requires Lost Reason; cancels open follow-ups and appointments |

**Rules:** any status can move to any other, except: Assigned needs an assignee; Converted and Lost are final and only Admin can reopen them (reopening is logged).

### 6.3 Conversion flow (lead → client)

1. BDR clicks **Convert** on a lead.
2. A form opens pre-filled from the lead; BDR adds services, agreement start date, contract value, address.
3. In one MongoDB transaction: create the Client, set lead status Converted with `convertedAt` and `client`, cancel pending follow-ups, write Activity and Audit entries.
4. The client appears under Clients, with the lead's full activity timeline attached.

### 6.4 Appointment statuses

| Status | Meaning | Side effects |
| --- | --- | --- |
| Scheduled | Booked by telecaller/BDR | Lead → Appointment Booked; BDR notified |
| Confirmed | Prospect confirmed | |
| Completed | Meeting held | Remarks required; prompt BDR to update lead status |
| Rescheduled | Moved to a new time | Old/new time saved in history; BDR notified |
| Cancelled | Will not happen | Reason in remarks |
| No Show | Prospect missed it | Prompt to schedule a follow-up |

### 6.5 Follow-up statuses

| Status | Meaning |
| --- | --- |
| Pending | Due in the future or today |
| Completed | Done; outcome recorded, Activity written |
| Missed | Past due and not completed (set by the reminder job) |
| Cancelled | No longer needed (e.g. lead converted or lost) |

### 6.6 Client statuses

Active, Inactive, On Hold, Completed — changed manually by Admin, Manager or the account manager; every change is logged.

---

## 7. API Endpoints

All endpoints live under `/api`, require a session (except login), and apply the role scope from section 3.

| Module | Method and path | Purpose |
| --- | --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Sign in/out, current user |
| Auth | `POST /auth/change-password` | Change own password |
| Dashboard | `GET /dashboard/summary?from&to` | 8 metric counts |
| Dashboard | `GET /dashboard/today` | Today's appointments, upcoming follow-ups, recent activity |
| Dashboard | `GET /dashboard/performance`, `GET /dashboard/conversion-trend` | Employee-wise and monthly stats |
| Leads | `GET /leads`, `POST /leads` | List with search/filters; create |
| Leads | `GET /leads/:id`, `PATCH /leads/:id`, `DELETE /leads/:id` | View, edit, soft delete |
| Leads | `PATCH /leads/:id/status` | Change status (with lostReason etc.) |
| Leads | `POST /leads/check-duplicate` | Check phone/email before saving |
| Leads | `POST /leads/import`, `GET /leads/import/:jobId` | Upload Excel/CSV; import result |
| Leads | `GET /leads/import/template` | Download blank template |
| Leads | `GET /leads/:id/activities`, `POST /leads/:id/activities` | Timeline; log call/email/note |
| Leads | `POST /leads/:id/convert` | Convert to client |
| Assignment | `POST /assignments` | Assign or reassign one or many leads |
| Assignment | `GET /assignments/allocation` | Lead count per employee by status |
| Assignment | `GET /leads/:id/assignments` | Assignment history |
| Follow-ups | `GET /followups?view=today\|overdue\|upcoming`, `POST /followups` | Lists; schedule |
| Follow-ups | `PATCH /followups/:id`, `POST /followups/:id/complete` | Edit; mark done with outcome |
| Appointments | `GET /appointments`, `POST /appointments` | List (calendar or table); book |
| Appointments | `PATCH /appointments/:id`, `POST /appointments/:id/reschedule` | Update status/remarks; reschedule |
| Clients | `GET /clients`, `GET /clients/:id`, `PATCH /clients/:id` | List, view, edit |
| Reports | `GET /reports/:type?from&to&team&user` | JSON for report screens |
| Reports | `GET /reports/:type/export?format=xlsx\|csv` | File download |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` | Bell list; mark read |
| Employees | `GET /users`, `POST /users`, `PATCH /users/:id` | Manage employees |
| Employees | `POST /users/:id/reset-password`, `PATCH /users/:id/status` | Reset password; activate/deactivate |
| Teams | `GET /teams`, `POST /teams`, `PATCH /teams/:id` | Manage teams |
| Settings | `GET /settings`, `PUT /settings/:key` | Lookup lists and config |
| Audit | `GET /audit-logs` | Admin only |
| Jobs | `POST /cron/reminders` | Called every 5 minutes; protected by a secret |

Report `:type` values: `leads-generated`, `leads-by-employee`, `leads-contacted`, `appointments-booked`, `appointments-completed`, `conversion-rate`, `lost-leads`, `pending-followups`, `employee-performance`, `sales-weekly`, `sales-monthly`.

---

## 8. Notifications, Reports, Import/Export, Non-Functional

### 8.1 Notifications (in-app)

| Trigger | Recipient | Created by |
| --- | --- | --- |
| Lead assigned | New assignee | Assignment service, immediately |
| Lead reassigned | Old and new assignee | Assignment service, immediately |
| Appointment in 60 / 15 min | Assigned BDR (and booker) | Reminder job |
| Appointment rescheduled | Assigned BDR and booker | Appointment service, immediately |
| Follow-up due in 30 min | Assignee | Reminder job |
| Follow-up overdue | Assignee and their manager | Reminder job (marks it Missed) |

The header bell polls `/api/notifications` every 60 seconds and shows an unread count. The reminder job runs every 5 minutes via a free cron (Vercel Cron, cron-job.org, or node-cron on a VPS); `dedupeKey` prevents duplicates.

### 8.2 Reports

- Built with MongoDB aggregation pipelines on indexed fields; every report takes a date range, team and employee filter.
- **Conversion rate** = converted leads ÷ leads created in the period.
- **Employee performance** = per user: leads handled, contacted, appointments booked/completed, follow-ups done vs missed, conversions, deal value.
- **Weekly/monthly sales** = converted count and total deal/contract value per week or month.
- **Export:** same filters, generated with SheetJS as `.xlsx` or `.csv`; each export is written to the audit log.

### 8.3 Lead import (Excel/CSV)

1. Download the template (columns match the lead fields).
2. Upload; the server parses with SheetJS (limit 5,000 rows / 5 MB per file).
3. Preview screen: valid rows, duplicates (phone/email matches existing or another row), and errors per row.
4. Confirm; valid rows are inserted with status New (or Assigned if an assignee column is given), duplicates skipped.
5. Result summary saved in `importjobs`, with an error file to download.

### 8.4 Non-functional requirements

| Requirement | How it is met |
| --- | --- |
| Secure login | bcrypt hashes, httpOnly secure cookies, login rate limit (5 tries / 15 min), password min 8 chars |
| Role-based access | Permission and scope checks in every API route; UI hides what the role cannot use |
| Responsive UI | Tailwind breakpoints; tables become cards on phones; tested at 360 px width |
| Fast loading | Indexed queries, pagination (25 rows default), server components, < 2 s page load target |
| Backup and recovery | Atlas snapshots (paid tiers) or a scheduled `mongodump` to cloud storage on the free tier; restore steps documented |
| Secure storage | TLS to the database, secrets in environment variables, no passwords or hashes in API responses |
| Activity and modification logs | `activities` for customer interactions, `auditlogs` for every create/update/delete/export |
| Many simultaneous users | Stateless API, connection pooling, atomic counters, transactions for conversion and assignment |

---

## 9. Delivery Plan

The build runs in 7 phases totalling about 10–15 hours of build time, or 3–5 working days including review. Each phase ends with something runnable to test. A single full-stack developer would typically need 6–8 weeks for the same scope.

| Phase | Deliverable | Build time | Review time |
| --- | --- | --- | --- |
| 1 | Project setup, DB connection, all models, login, roles, layout and navigation | 1–2 h | 30 min |
| 2 | Leads: CRUD, search and filters, duplicate check, Excel/CSV import, activity timeline | 2–3 h | 1 h |
| 3 | Lead assignment and history, Employee and Team management | 1–2 h | 30 min |
| 4 | Follow-ups (today, overdue, reminders) and Appointments (calendar, reschedule) | 2 h | 1 h |
| 5 | Lead conversion, Clients, Lost with reason | 1 h | 30 min |
| 6 | Dashboard, notifications and reminder job, all reports with Excel/CSV export | 2–3 h | 1 h |
| 7 | Settings, audit log screen, seed data, polish, deployment and backup guide | 1–2 h | 1 h |

### Open questions

- Which database: MongoDB Atlas free tier (needs a connection string) or local MongoDB Community?
- Should a BDR be able to see unassigned leads and pick them up, or only leads assigned by a manager?
- Is Deal Value in INR only, or are other currencies needed?
- Where will it be hosted for company use (affects cron and backup setup)?
