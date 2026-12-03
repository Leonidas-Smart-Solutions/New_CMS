# CRM Portal — Module Guide

A plain-language walkthrough of the app, one module at a time: **what it does, who uses it, how it works, and which files hold the code.**

Companion docs: [Feature List](CRM-Feature-List.md) · [Application Flows](CRM-Application-Flows.md) · [Technical Design](CRM-Technical-Design.md)

---

## Contents

- [Part 1 — How the app is built (read this first)](#part-1--how-the-app-is-built-read-this-first)
- [Part 2 — Modules](#part-2--modules)
  1. [Login & Security](#1-login--security)
  2. [Employees & Teams](#2-employees--teams)
  3. [Dashboard](#3-dashboard)
  4. [Leads](#4-leads)
  5. [Lead Import](#5-lead-import)
  6. [Lead Assignment](#6-lead-assignment)
  7. [Follow-ups](#7-follow-ups)
  8. [Appointments & Calendar](#8-appointments--calendar)
  9. [Clients](#9-clients)
  10. [Activity Timeline](#10-activity-timeline)
  11. [Notifications & Reminders](#11-notifications--reminders)
  12. [Reports](#12-reports)
  13. [Settings & Audit Log](#13-settings--audit-log)
  14. [Attendance](#14-attendance)
  15. [Payroll](#15-payroll)
  16. [Leave Management](#16-leave-management)
- [Part 3 — Shared building blocks](#part-3--shared-building-blocks)
- [Part 4 — How to add or change something](#part-4--how-to-add-or-change-something)

---

# Part 1 — How the app is built (read this first)

## The big picture

The whole app is **one Next.js project** talking to **one MongoDB database**.

```mermaid
flowchart LR
    U["User's browser"] -->|opens a page| P["Page<br/>src/app/(app)/..."]
    U -->|clicks Save / button| A["API route<br/>src/app/api/..."]
    P --> S["Service<br/>src/services/..."]
    A --> S
    S --> M["Model<br/>src/models/..."]
    M --> DB[(MongoDB)]
```

Every module follows the **same 4 layers**. Once you understand one module, you understand them all.

| Layer | Folder | Job | Example (Leads) |
| --- | --- | --- | --- |
| **Page** | `src/app/(app)/` | What the user sees. Reads data and shows it. | [leads/page.tsx](../src/app/(app)/leads/page.tsx) |
| **API route** | `src/app/api/` | Receives form submits / button clicks. Just 3 lines: check permission → call service. | [api/leads/route.ts](../src/app/api/leads/route.ts) |
| **Service** | `src/services/` | **All the business rules** ("a lost lead needs a reason", "telecallers can't assign"). | [lead.service.ts](../src/services/lead.service.ts) |
| **Model** | `src/models/` | Shape of the data saved in MongoDB, plus indexes. | [Lead.ts](../src/models/Lead.ts) |

> **Golden rule:** business logic lives only in **services**. Pages and API routes never contain rules — they call the service. That's why nothing is written twice.

## What happens when a user clicks "Save"

Example: a telecaller adds a lead.

1. The **Add lead** page shows a form built by the shared `<Form>` component.
2. The user clicks **Save** → the form sends JSON to `POST /api/leads`.
3. The API route wrapper `route()` ([src/lib/api.ts](../src/lib/api.ts)):
   - connects to MongoDB,
   - checks the user is logged in,
   - checks the role has permission `leads.create`.
4. It calls `createLead(user, body)` in [lead.service.ts](../src/services/lead.service.ts), which:
   - validates the input (required fields, phone format),
   - checks for duplicates,
   - generates the code `LD-000011`,
   - saves the lead,
   - writes a timeline entry and an audit log entry.
5. If something is wrong, the service throws an error like *"This contact already exists"*. The wrapper turns it into a JSON error and the form shows it next to the right field.
6. On success, the form redirects to the new lead's page.

## Who can see what (access control)

Two checks protect every request:

| Check | Question | Where |
| --- | --- | --- |
| **Permission** | *Can this role do this action at all?* (e.g. can a BDR import leads? No.) | [src/lib/permissions.ts](../src/lib/permissions.ts) — one table of permission → roles |
| **Scope** | *Which records can this person see?* | [src/services/scope.ts](../src/services/scope.ts) — added to every database query |

Scope rules:

| Role | Sees |
| --- | --- |
| **Admin** | Everything |
| **Manager** | Records owned by anyone in their team |
| **BDR** | Leads assigned to them (or created by them) |
| **Telecaller** | Leads they created, appointments they booked |
| **HR** | No sales data. Everyone's attendance and pay (except changing their own) |

If someone opens a record outside their scope, they get **"not found"** — the app doesn't even reveal that it exists.

## Where fixed lists live

Every status, type and role (lead statuses, appointment statuses, follow-up types…) is defined **once** in [src/lib/constants.ts](../src/lib/constants.ts). The database model, validation, dropdown filters and coloured badges all read from there. Add a status there and it appears everywhere.

---

# Part 2 — Modules

Each module below follows the same layout: **Purpose → Who uses it → Screens → How it works → Key rules → Files.**

---

## 1. Login & Security

**Purpose:** Only employees can get in, and each sees only what their role allows.

**Who uses it:** Everyone.

**Screens**
- `/login` — email + password (with 👁 show/hide).
- `/profile` — change your own password (opened from the top-right user menu).

**How it works**
1. Login checks the email and password (passwords are stored as bcrypt hashes, never in plain text).
2. On success, the server puts a signed **session token** in a secure cookie, valid for **8 hours**.
3. On every page/API call the token is checked, and the user is reloaded from the database — so if an Admin deactivates someone, they're logged out immediately.
4. [src/proxy.ts](../src/proxy.ts) sends anyone without a valid cookie to `/login`.

**Key rules**
- 5 wrong passwords in 15 minutes → locked out for 15 minutes (stored in MongoDB, so it works across multiple servers).
- "Invalid email or password" is shown for both a wrong email and a wrong password, so attackers can't discover valid emails.
- New employees and password resets get **"must change password"** — they can't use the app until they set a new one.

**Files**

| What | File |
| --- | --- |
| Login logic, change password | [services/auth.service.ts](../src/services/auth.service.ts) |
| Session token (create/verify) | [lib/session.ts](../src/lib/session.ts) |
| "Who is logged in?" helper | [lib/auth.ts](../src/lib/auth.ts) |
| Role permission table | [lib/permissions.ts](../src/lib/permissions.ts) |
| Redirect to login | [proxy.ts](../src/proxy.ts) |
| Pages | [login/page.tsx](../src/app/login/page.tsx), [profile/page.tsx](../src/app/(app)/profile/page.tsx) |
| Data | [models/User.ts](../src/models/User.ts), [models/LoginAttempt.ts](../src/models/LoginAttempt.ts) |

---

## 2. Employees & Teams

**Purpose:** Manage who works in the CRM, their role, and which team they belong to.

**Who uses it:** Admin (full control), Manager (view own team).

**Screens** — `/employees`
- **Employees tab:** list with search and filters; Add / Edit / Reset password / Deactivate / Activate.
- **Teams tab:** list of teams with manager and member count; Add / Edit.

**How it works**
- Adding an employee generates a code (`EMP-0001`) and sets "must change password".
- **Reset password** creates a temporary password and shows it **once** to the Admin.
- A team has one Manager. The Manager sees all records of people in their team.

**Key rules**
- BDRs and Telecallers **must** belong to a team.
- **Deactivating** someone who still owns open leads, follow-ups, appointments or clients requires choosing a **replacement** — everything is handed over automatically (with history and a notification).
- You can't deactivate yourself. Employees are never deleted (history stays intact).
- You can't change a BDR's role while they still have open leads.

**Files**

| What | File |
| --- | --- |
| All employee & team logic | [services/user.service.ts](../src/services/user.service.ts) |
| Page | [employees/page.tsx](../src/app/(app)/employees/page.tsx) |
| API | [api/users/](../src/app/api/users/), [api/teams/](../src/app/api/teams/) |
| Data | [models/User.ts](../src/models/User.ts), [models/Team.ts](../src/models/Team.ts) |

---

## 3. Dashboard

**Purpose:** One screen showing how things stand today.

**Who uses it:** Everyone — but each role sees **their own** numbers (Admin → company, Manager → team, BDR/Telecaller → personal).

**Screen** — `/dashboard`
- **8 metric cards:** Total, New, Assigned, Contacted, Appointments Booked, Follow-ups Pending, Converted, Lost. Click any card to open that filtered list.
- **Date range** picker (defaults to the current month).
- **Today's appointments**, **Upcoming follow-ups** (with overdue count).
- **Charts:** monthly created vs converted (12 months), pipeline by status.
- **Recent activity** feed.
- **Employee performance** table (Admin/Manager only).

**How it works**
`getDashboard()` runs several counts in parallel, each with the user's scope applied, so the same code serves every role.

**Files**

| What | File |
| --- | --- |
| Data | [services/dashboard.service.ts](../src/services/dashboard.service.ts) |
| Page | [dashboard/page.tsx](../src/app/(app)/dashboard/page.tsx) |
| Chart component | [components/ui/Chart.tsx](../src/components/ui/Chart.tsx) |

---

## 4. Leads

**Purpose:** The heart of the CRM — every prospect, from first call to conversion.

**Who uses it:** Everyone (each within their scope).

**Screens**
- `/leads` — list with tabs (All, Open, Unassigned, My leads, Follow-up today, Converted, Lost, Deleted*), search, filters, paging.
- `/leads/new` — add a lead.
- `/leads/[id]` — **lead page**: details, action buttons, log-an-interaction box, timeline, follow-ups, appointments, assignment history.
- `/leads/[id]/edit` — edit details.

**The 10 statuses**

```mermaid
flowchart LR
    New --> Assigned --> Contacted --> Interested --> AB[Appointment Booked]
    AB --> PS[Proposal Shared] --> Negotiation --> Converted
    Contacted --> FR[Follow-up Required]
    Interested --> FR
    FR --> Contacted
    Contacted & Interested & AB & PS & Negotiation --> Lost
```

**How status changes happen**

| To get to… | Happens via | Automatic? |
| --- | --- | --- |
| Assigned | Assign button | ✔ when a New lead is assigned |
| Contacted | Log a call/email/meeting | ✔ on the first interaction |
| Appointment Booked | Book appointment | ✔ when booked |
| Follow-up Required | Change status (asks for a follow-up date) | |
| Interested, Proposal Shared, Negotiation | Change status button | |
| Converted | **Convert** button (creates the client) | |
| Lost | **Mark lost** button (reason required) | |

**Key rules**
- **No duplicates:** the same phone number or email can't exist on two active leads. Warned while typing, blocked on save, and enforced by a database index.
- **Telecallers** can edit their own lead only until it's assigned, and can move status only up to *Appointment Booked*.
- **Converted / Lost** leads are closed. Only Admin/Manager can **reopen** Lost leads; only Admin can reopen Converted ones.
- If two people edit the same lead at once, the second save is stopped with *"updated by someone else"*.
- **Delete** (Admin only) is a soft delete — the lead can be restored.
- Logging a call with outcome *Not interested* opens the Mark Lost dialog; *Call back later* opens Schedule Follow-up.

**Files**

| What | File |
| --- | --- |
| Lead rules (create, edit, status, lost, reopen, delete, duplicates) | [services/lead.service.ts](../src/services/lead.service.ts) |
| Shared lead helpers (find lead in scope, log status change) | [services/lead-access.ts](../src/services/lead-access.ts) |
| Pages | [leads/](../src/app/(app)/leads/) |
| API | [api/leads/](../src/app/api/leads/) |
| Data | [models/Lead.ts](../src/models/Lead.ts) |

---

## 5. Lead Import

**Purpose:** Add many leads at once from Excel or CSV.

**Who uses it:** Admin, Manager.

**Screen** — `/leads/import`

**How it works** (3 steps)
1. **Download template** (or use [samples/lead-import-sample.xlsx](../samples/lead-import-sample.xlsx)).
2. **Upload → Preview.** Each row is checked and sorted into **Valid / Duplicates / Errors**. Column names are matched automatically (e.g. "Mobile" → Contact Number).
3. **Import** — only valid rows are saved. Rows with an *Assigned Employee Email* are assigned straight away (one summary notification per employee).

**Key rules**
- Max 5,000 rows / 5 MB, `.xlsx` or `.csv`.
- Lead Source and Industry must match the Settings lists.
- Duplicates are detected against the database **and** within the same file.
- Every import is recorded in *Import history* and the audit log.

**Files**

| What | File |
| --- | --- |
| Import logic | [services/import.service.ts](../src/services/import.service.ts) |
| Excel/CSV read & write | [lib/excel.ts](../src/lib/excel.ts) |
| Page & wizard | [leads/import/](../src/app/(app)/leads/import/) |

---

## 6. Lead Assignment

**Purpose:** Give leads to BDRs and keep workload balanced.

**Who uses it:** Admin (any employee), Manager (own team only).

**Screen** — `/assignment`
- **Allocation table:** each BDR × each status, with total open leads. Click a number to see those leads.
- **Unassigned queue:** tick leads → pick one BDR (**Assign**) or several (**Distribute equally**).
- Single-lead **Assign / Reassign** is also on the lead page.

**How it works**
- **Distribute equally** shares leads round-robin, starting with whoever currently has the fewest open leads.
- Every assignment writes an **assignment history** record (who, from whom, to whom, when, why) and a timeline entry.
- On **reassign**, pending follow-ups and upcoming appointments move to the new person too (optional checkbox).

**Key rules**
- Reassigning requires a **reason**.
- Closed (Converted/Lost) leads are skipped.
- New owner gets a notification; on reassign, the old owner is told too. Bulk assignments send **one summary** notification per person.

**Files**

| What | File |
| --- | --- |
| Assignment logic | [services/assignment.service.ts](../src/services/assignment.service.ts) |
| Page | [assignment/](../src/app/(app)/assignment/) |
| Data | [models/Assignment.ts](../src/models/Assignment.ts) |

---

## 7. Follow-ups

**Purpose:** Never miss a promised call, email or meeting.

**Who uses it:** Everyone (own follow-ups; Manager sees team).

**Screen** — `/follow-ups`
- Tabs: **Today**, **Overdue** (red count), **Upcoming**, **Completed**, **All**.
- Each row: **Complete** (enter outcome), **Reschedule** (new time + reason), **Cancel** (reason).
- Also scheduled from the lead page.

**Follow-up statuses:** Pending → Completed / Missed / Cancelled.

**How it works**
- 30 minutes before it's due → reminder notification.
- 1 hour after it's due and still pending → marked **Missed**, assignee notified, and the Manager gets a daily digest of overdue follow-ups.
- Completing a missed one is allowed — it's flagged **Late** in lists and reports.
- The lead's "Next follow-up" date (shown in the leads list) updates automatically.

**Files**

| What | File |
| --- | --- |
| Follow-up logic | [services/followup.service.ts](../src/services/followup.service.ts) |
| Page | [follow-ups/page.tsx](../src/app/(app)/follow-ups/page.tsx) |
| Row buttons (shared) | [components/crm/RowActions.tsx](../src/components/crm/RowActions.tsx) |
| Data | [models/FollowUp.ts](../src/models/FollowUp.ts) |

---

## 8. Appointments & Calendar

**Purpose:** Track meetings booked by telecallers and held by BDRs.

**Who uses it:** Telecaller books · BDR holds the meeting and records the outcome · Manager/Admin oversee.

**Screen** — `/appointments`

| View | What you see |
| --- | --- |
| **Day** | Hourly rows (8 AM–8 PM); click an empty hour to book it |
| **Week** (default) | 7 columns; **+** on each day to book |
| **Month** | Full month grid, up to 3 meetings per day + "+N more" |
| **List** | Table with filters and paging |
| **Needs outcome** | Past meetings nobody updated yet |

Click any meeting → **side panel** with all details, **Join meeting**, map link, **Add to calendar** (.ics for Google/Outlook/Apple), **Open lead**, and action buttons.

**Appointment statuses:** Scheduled → Confirmed → Completed, or Rescheduled / Cancelled / No Show.

**How it works**
1. **Book:** choose lead, date/time, duration, BDR, Online (link) or Offline (location). The lead moves to *Appointment Booked* and the BDR is notified. If the lead had no owner, it's assigned to that BDR.
2. **Before the meeting:** reminders 60 and 15 minutes before.
3. **Confirm / Reschedule / Cancel:** reschedules keep a history (3+ times shows a warning badge); both BDR and booker are notified.
4. **After the meeting:** the BDR clicks **Complete** and picks the next step:
   - Proposal / Negotiation → lead status updates
   - Follow-up / Convert / Lost → the lead page opens with that dialog ready
5. **No show** → prompts a follow-up.
6. Meetings that ended without an outcome get an amber **Outcome?** tag and appear under **Needs outcome** (BDR is reminded 2 hours after).

**Key rules**
- **No double-booking:** a BDR can't have overlapping meetings (uses real duration).
- Only the **assigned BDR** (or Manager/Admin) can record the outcome.
- Cancelling puts the lead back to its previous status (if no other meeting is active).

**Files**

| What | File |
| --- | --- |
| Appointment logic (book, actions, calendar data, .ics) | [services/appointment.service.ts](../src/services/appointment.service.ts) |
| Page | [appointments/page.tsx](../src/app/(app)/appointments/page.tsx) |
| Day/Week/Month views + detail panel | [components/crm/AppointmentCalendar.tsx](../src/components/crm/AppointmentCalendar.tsx) |
| Data | [models/Appointment.ts](../src/models/Appointment.ts) |

---

## 9. Clients

**Purpose:** Converted leads become clients, managed by an account manager.

**Who uses it:** Admin, Manager, BDR (as account manager). Telecallers don't see clients.

**Screens**
- `/clients` — list with search and filters (status, service, industry, account manager).
- `/clients/[id]` — details, **Edit**, **Change status**, log interactions, full history, and an **Origin** card (original lead, who sourced it, who converted it, days to convert).

**How it works — conversion**
On the lead page, **Convert** opens a form pre-filled from the lead. You add services, agreement start date, contract value and account manager. Then, **all in one step** (a database transaction — all or nothing):
1. Client created (`CL-000001`).
2. Lead marked *Converted* and linked to the client.
3. Open follow-ups and appointments for that lead are cancelled.
4. Timeline + audit entries written; Manager and account manager notified.

**Client statuses:** Active, Inactive, On Hold, Completed (a reason is required for anything other than Active).

**Key rules**
- Only Admin/Manager can change the account manager.
- The client's timeline includes the **whole** lead history from before conversion.

**Files**

| What | File |
| --- | --- |
| Client logic (convert, list, edit) | [services/client.service.ts](../src/services/client.service.ts) |
| Pages | [clients/](../src/app/(app)/clients/) |
| Data | [models/Client.ts](../src/models/Client.ts) |

---

## 10. Activity Timeline

**Purpose:** A complete history of every interaction with a lead or client.

**Who uses it:** Everyone (on lead and client pages).

**How it works**
- **Manual entries:** the *Log an interaction* box — Call (with outcome), Email, Meeting, Note.
- **Automatic entries:** every status change, assignment, follow-up and appointment action writes one.
- Each entry records **who, when, type and description**. Entries can't be edited or deleted (add a new note to correct something).

**Activity vs Audit log**

| | Activity timeline | Audit log |
| --- | --- | --- |
| For | Sales staff | Admin |
| Shows | Business story of a lead ("Called — interested") | Technical record of every change (field: old → new) |
| Where | Lead & client pages | Settings → Audit log |

**Files**

| What | File |
| --- | --- |
| Activity logic | [services/activity.service.ts](../src/services/activity.service.ts) |
| Timeline component | [components/crm/Timeline.tsx](../src/components/crm/Timeline.tsx) |
| Data | [models/Activity.ts](../src/models/Activity.ts) |

---

## 11. Notifications & Reminders

**Purpose:** Tell people what needs their attention.

**Who uses it:** Everyone — via the 🔔 bell in the top bar.

**How it works**
- The bell checks for new notifications **every 60 seconds** and shows an unread count. Click one to open the related lead/appointment.
- **Instant notifications** are created by the modules themselves (lead assigned, appointment booked/rescheduled/cancelled, lead converted…).
- **Timed reminders** are created by the **reminder job**, which runs every 5 minutes:

| Reminder | When |
| --- | --- |
| Appointment coming up | 60 and 15 minutes before |
| Record meeting outcome | 2 hours after a meeting with no outcome |
| Follow-up due | 30 minutes before |
| Follow-up overdue (→ Missed) | 1 hour after due |
| Manager digest of overdue follow-ups | Once a day after 9 AM |

**How the reminder job runs**
- Locally / on a single server: automatically inside the app (`ENABLE_INTERNAL_SCHEDULER=true`).
- On Vercel / serverless: any free cron service calls `POST /api/cron/reminders` with the secret.
- Running it twice is harmless — each reminder has a unique key so it's never sent twice.
- Old notifications are auto-deleted after 90 days.

**Files**

| What | File |
| --- | --- |
| Sending notifications | [services/notification.service.ts](../src/services/notification.service.ts) |
| Reminder job | [services/reminder.service.ts](../src/services/reminder.service.ts) |
| In-app scheduler | [instrumentation.ts](../src/instrumentation.ts) |
| Bell | [components/layout/NotificationBell.tsx](../src/components/layout/NotificationBell.tsx) |
| Data | [models/Notification.ts](../src/models/Notification.ts) |

---

## 12. Reports

**Purpose:** Measure team and sales performance.

**Who uses it:** Admin (whole company), Manager (own team).

**Screen** — `/reports`
- Pick a report on the left; filter by **date range, team, employee, lead source**.
- Each report shows summary numbers, a chart and a table.
- **Export Excel** / **Export CSV** with the same filters (every export is audit-logged).

**The 11 reports**

| Report | Answers |
| --- | --- |
| Total Leads Generated | How many leads came in, per day/week/month, and from which sources? |
| Leads Assigned Employee-wise | How many leads did each person get, and where do they stand? |
| Leads Contacted | Who moved leads to *Contacted*? |
| Appointments Booked | How many meetings did each telecaller book, and how many happened? |
| Appointments Completed | Each BDR's completed / cancelled / no-show and show rate |
| Lead Conversion Rate | Converted ÷ assigned, per employee |
| Lost Leads | Why are we losing leads? |
| Pending Follow-ups | Who has overdue follow-ups, and how old are they? |
| Employee Performance | One row per person: leads, calls, meetings, follow-ups, conversions, deal value |
| Weekly / Monthly Sales | Conversions and contract value over time |

**How it works**
Each report is one entry in a list inside [report.service.ts](../src/services/report.service.ts) that returns *title + columns + rows + chart*. The **same result** feeds the screen, the Excel file and the CSV file — so adding a report means adding one entry.

**Files**

| What | File |
| --- | --- |
| All reports | [services/report.service.ts](../src/services/report.service.ts) |
| Excel/CSV export | [lib/excel.ts](../src/lib/excel.ts), [api/reports/[type]/route.ts](../src/app/api/reports/[type]/route.ts) |
| Page | [reports/page.tsx](../src/app/(app)/reports/page.tsx) |

---

## 13. Settings & Audit Log

**Purpose:** Let the Admin control dropdown values and see every change made in the system.

**Who uses it:** Admin only.

**Screens**
- `/settings` — edit 4 lists: **Lead Sources, Industries, Services, Lost Reasons** (add, remove, reorder, save).
- `/settings/audit` — **Audit log**: every create, update, delete, login, import and export, with user, time and field changes. Filter by action, record type, date, or record code (e.g. `LD-000001`).

**Key rules**
- Removing a value hides it from dropdowns but doesn't change existing records.
- Leads and imports can only use values that exist in these lists.
- The audit log is read-only.

**Files**

| What | File |
| --- | --- |
| Settings logic | [services/settings.service.ts](../src/services/settings.service.ts) |
| Audit logic | [services/audit.service.ts](../src/services/audit.service.ts) |
| Pages | [settings/](../src/app/(app)/settings/) |
| Data | [models/Setting.ts](../src/models/Setting.ts), [models/AuditLog.ts](../src/models/AuditLog.ts) |

---

## 14. Attendance

**Purpose:** Daily attendance for every employee, feeding payroll.

**Who uses it:** Everyone checks in/out · **HR/Admin** mark and correct · **Manager** views own team (read-only).

**Screen** — `/attendance`
- **Today card** (everyone, also on the Dashboard): **Check in → Start break / End break → Check out**. Break time is not counted as work; checking out ends an open break.
- **Daily register** (HR/Admin/Manager): every employee's status for a date; **Mark / Edit** a day, **Mark holiday** for everyone.
- **Monthly summary**: present, half day, absent, leave, holiday, not marked, late and **payable days** per employee; **Fill unmarked**; **Excel/CSV export**.
- **Calendar**: month grid for yourself or any employee you can see.
- **Holidays** (everyone): company holiday calendar by year. HR/Admin **add / rename / remove**, or **Import Excel** (columns *Date*, *Holiday Name*; template download; re-import updates names, never duplicates).
- **Settings** (HR/Admin): **weekly off days** (any combination, e.g. Sat + Sun), office start time, grace period, half-day hours.

**Statuses:** Present · Half day · Absent · Paid leave · Unpaid leave · Holiday (+ derived: Weekly off, Not marked, Upcoming).

**Key rules** (configurable on the Settings tab — [attendance-config.service.ts](../src/services/attendance-config.service.ts); defaults in `ATTENDANCE_RULES`)
- Default: office starts 09:30, check-in after 09:45 is **Late**, under 4 h worked (after breaks) is a **Half day**, Sunday is the weekly off.
- Weekly offs and holidays are paid days and are skipped when counting leave.
- Future dates can only be marked as leave or holiday.
- HR can't change **their own** attendance — an Admin does that. Employees are notified when HR changes their day.

**Files:** [attendance.service.ts](../src/services/attendance.service.ts) · [attendance/page.tsx](../src/app/(app)/attendance/page.tsx) · [api/attendance/](../src/app/api/attendance/) · [models/Attendance.ts](../src/models/Attendance.ts) · [components/hr/](../src/components/hr/)

---

## 15. Payroll

**Purpose:** Monthly salaries calculated from attendance.

**Who uses it:** **HR/Admin** run payroll · **Manager** views team salaries and payslips (read-only) · everyone sees their own paid payslips.

**Screen** — `/payroll`
- **Salary structures:** set each employee's monthly Basic, HRA, other allowances and fixed deductions (PF, professional tax, TDS, other).
- **Monthly payroll:** **Generate payroll** → draft payslips; **Adjust** (bonus / one-off deduction); **Mark paid** or **Mark all paid**; Excel export.
- **My payslips** and the printable payslip page `/payroll/[id]` (Print / Save PDF).

**How pay is calculated** (`calculatePay` in [payroll.service.ts](../src/services/payroll.service.ts))
1. **Payable days** = present + paid leave + holidays + weekly offs + days still ahead, with half day = ½. Absent, unpaid leave and past working days left unmarked are **loss of pay (LOP)**.
2. Each earning × payable days ÷ days in month → **earned gross**.
3. **Net pay** = earned gross + bonus − fixed deductions − one-off deduction.

**Key rules**
- Generating again recalculates **drafts** only (bonus/deductions kept); **paid** payslips are locked. Only an Admin can reopen a paid one.
- Employees see a payslip only once it's **Paid**, and are notified then.
- HR can't set or pay **their own** salary; HR can't create, edit or reset **Admin** accounts.

**Files:** [payroll.service.ts](../src/services/payroll.service.ts) · [payroll/](../src/app/(app)/payroll/) · [api/payroll/](../src/app/api/payroll/) · [models/SalaryStructure.ts](../src/models/SalaryStructure.ts), [models/Payslip.ts](../src/models/Payslip.ts)

---

## 16. Leave Management

**Purpose:** Apply for, approve and track leave (Requirement doc Module 3).

**Who uses it:** Everyone applies · the **reporting manager** (team manager) approves · **HR** approves for people without a manager and sets policy · **Admin** can do everything.

**Screen** — `/leaves` (balance tiles + **Apply for leave** are also on the Dashboard)
- **My leaves:** history by year, status, approver comments, **Cancel** a pending request.
- **Approvals:** pending requests you can decide — **Approve** (optional comment) / **Reject** (comment required).
- **Team calendar:** who is on leave in a month; **Monthly leave report** (Excel). HR can **Revoke** an approved leave.
- **Balances:** every employee's SL / EL / LWP; **Leave policy** (days per year) and **Adjust balance** (HR/Admin); Excel export.

**Leave types:** Sick Leave (SL) and Earned/Privilege Leave (EL/PL) use a yearly balance; Unpaid Leave (LWP) has no limit and reduces pay.

**Workflow:** employee applies → reporting manager notified (or HR if there is no manager; Admin for HR's own leave) → approve/reject → employee notified → balance updates and the days are written into attendance (SL/EL = Paid leave, LWP = Unpaid leave), so payroll picks them up automatically.

**Key rules**
- Weekly offs and holidays inside the dates are not counted; half day = 0.5 (single date only).
- No overlapping requests; can't request more SL/EL than is free (balance − pending); apply up to 30 days back.
- Nobody approves their own leave (except Admin); managers only decide their own team's requests.
- Revoking an approved leave removes the attendance it created.

**Files:** [leave.service.ts](../src/services/leave.service.ts) · [leaves/page.tsx](../src/app/(app)/leaves/page.tsx) · [api/leaves/](../src/app/api/leaves/) · [models/Leave.ts](../src/models/Leave.ts) · [components/hr/LeaveSummary.tsx](../src/components/hr/LeaveSummary.tsx)

---

# Part 3 — Shared building blocks

These are reused by every module, which is why the modules themselves stay small.

| Building block | What it does | File |
| --- | --- | --- |
| `route()` | Wraps every API route: DB connect, login check, permission check, error → JSON | [lib/api.ts](../src/lib/api.ts) |
| `scopeFor()` | Adds "who can see what" to every query | [services/scope.ts](../src/services/scope.ts) |
| Constants | Every status/type/role list, with labels and badge colours | [lib/constants.ts](../src/lib/constants.ts) |
| Validation helpers | Phone normalising, required text, emails, dates, field-level error messages | [lib/validation.ts](../src/lib/validation.ts) |
| Date helpers | Timezone-aware (IST) "today", week, month, formatting | [lib/dates.ts](../src/lib/dates.ts) |
| `<Form>` | Renders **any** form from a field list, sends it to the API, shows errors | [components/forms/Form.tsx](../src/components/forms/Form.tsx) |
| Form definitions | **Every form in the app**, defined once (lead, status, follow-up, appointment, convert…) | [components/forms/definitions.ts](../src/components/forms/definitions.ts) |
| `<ActionButton>` | A button that opens a dialog with a form or a confirmation | [components/forms/ActionButton.tsx](../src/components/forms/ActionButton.tsx) |
| `<FilterBar>` / `<Tabs>` | Search, filters and tabs stored in the URL (bookmarkable) | [components/forms/FilterBar.tsx](../src/components/forms/FilterBar.tsx) |
| `<DataTable>` | Every list; turns into cards on phones | [components/ui/DataTable.tsx](../src/components/ui/DataTable.tsx) |
| `<Chart>` | Every chart (dashboard + reports) | [components/ui/Chart.tsx](../src/components/ui/Chart.tsx) |
| Layout | Sidebar menu, top bar, bell, user menu | [components/layout/](../src/components/layout/) |

### Readable codes

Records get human-friendly codes from a counter collection ([models/Counter.ts](../src/models/Counter.ts)):

| Record | Code |
| --- | --- |
| Lead | `LD-000001` |
| Appointment | `AP-000001` |
| Client | `CL-000001` |
| Follow-up | `FU-000001` |
| Employee | `EMP-0001` |

---

# Part 4 — How to add or change something

### Add a new field to leads (e.g. "LinkedIn profile")
1. **Model:** add `linkedin: String` in [models/Lead.ts](../src/models/Lead.ts).
2. **Validation:** add `linkedin: optionalUrl` to `leadFields` in [lead.service.ts](../src/services/lead.service.ts).
3. **Form:** add one line to `leadFields()` in [definitions.ts](../src/components/forms/definitions.ts) → Add and Edit forms both get it.
4. **Display:** add it to the Details card in [leads/[id]/page.tsx](../src/app/(app)/leads/[id]/page.tsx).

### Add a new lead status
Add one line to `LEAD_STATUSES` in [constants.ts](../src/lib/constants.ts). Filters, badges, validation and reports pick it up.

### Change who can do something
Edit the role list next to the permission in [permissions.ts](../src/lib/permissions.ts). Both the API and the buttons on screen follow it.

### Add a new report
Add one entry to `REPORTS` in [report.service.ts](../src/services/report.service.ts) (title + query returning columns and rows). It appears in the menu with chart and Excel/CSV export automatically.

### Add a new notification
Call `notify([userId], { type, title, message, link })` from any service, and add the type to `NOTIFICATION_TYPES` in [constants.ts](../src/lib/constants.ts).
