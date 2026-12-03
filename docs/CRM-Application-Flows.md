# CRM Portal — Application Flows

**Version:** 1.0 · **Date:** 2026-11-27 · **Companion to:** [CRM-Technical-Design.md](CRM-Technical-Design.md)

This document explains every flow in the CRM: who starts it, what they see, what they do, what the system does behind the scenes, what gets saved, who gets notified, and what can go wrong. Collection and field names match the Technical Design doc.

---

## Table of Contents

**A. End-to-end**
- [A1. The complete lead journey](#a1-the-complete-lead-journey)

**B. Access**
- [B1. Login](#b1-login)
- [B2. Logout and session expiry](#b2-logout-and-session-expiry)
- [B3. Change own password](#b3-change-own-password)
- [B4. Admin resets a user's password](#b4-admin-resets-a-users-password)

**C. Administration**
- [C1. First-time setup](#c1-first-time-setup)
- [C2. Create / edit an employee](#c2-create--edit-an-employee)
- [C3. Deactivate an employee (and hand over their leads)](#c3-deactivate-an-employee-and-hand-over-their-leads)
- [C4. Create / edit a team](#c4-create--edit-a-team)
- [C5. Manage settings lists](#c5-manage-settings-lists)

**D. Leads**
- [D1. Add a lead manually](#d1-add-a-lead-manually)
- [D2. Duplicate check](#d2-duplicate-check)
- [D3. Import leads from Excel/CSV](#d3-import-leads-from-excelcsv)
- [D4. Search and filter leads](#d4-search-and-filter-leads)
- [D5. View a lead (lead detail page)](#d5-view-a-lead-lead-detail-page)
- [D6. Edit lead details](#d6-edit-lead-details)
- [D7. Log an interaction (call, email, meeting, note)](#d7-log-an-interaction-call-email-meeting-note)
- [D8. Change lead status](#d8-change-lead-status)
- [D9. Mark a lead as Lost](#d9-mark-a-lead-as-lost)
- [D10. Reopen a Lost or Converted lead](#d10-reopen-a-lost-or-converted-lead)
- [D11. Delete a lead](#d11-delete-a-lead)

**E. Assignment**
- [E1. Assign a lead](#e1-assign-a-lead)
- [E2. Bulk assign leads](#e2-bulk-assign-leads)
- [E3. Reassign a lead](#e3-reassign-a-lead)
- [E4. View employee-wise allocation](#e4-view-employee-wise-allocation)

**F. Follow-ups**
- [F1. Schedule a follow-up](#f1-schedule-a-follow-up)
- [F2. Work today's follow-up list](#f2-work-todays-follow-up-list)
- [F3. Complete a follow-up](#f3-complete-a-follow-up)
- [F4. Reschedule or cancel a follow-up](#f4-reschedule-or-cancel-a-follow-up)
- [F5. Overdue follow-ups](#f5-overdue-follow-ups)

**G. Appointments**
- [G1. Book an appointment (telecaller)](#g1-book-an-appointment-telecaller)
- [G2. Confirm an appointment](#g2-confirm-an-appointment)
- [G3. Reschedule an appointment](#g3-reschedule-an-appointment)
- [G4. Cancel an appointment](#g4-cancel-an-appointment)
- [G5. Record the meeting outcome (complete)](#g5-record-the-meeting-outcome-complete)
- [G6. No Show](#g6-no-show)
- [G7. Appointment calendar](#g7-appointment-calendar)

**H. Conversion and clients**
- [H1. Convert a lead to a client](#h1-convert-a-lead-to-a-client)
- [H2. View and edit a client](#h2-view-and-edit-a-client)
- [H3. Change client status](#h3-change-client-status)
- [H4. Change account manager](#h4-change-account-manager)

**I. Dashboard, notifications, reports**
- [I1. Dashboard (per role)](#i1-dashboard-per-role)
- [I2. Notifications (bell)](#i2-notifications-bell)
- [I3. Reminder job (background)](#i3-reminder-job-background)
- [I4. Run a report](#i4-run-a-report)
- [I5. Export a report to Excel/CSV](#i5-export-a-report-to-excelcsv)

**J. System and audit**
- [J1. Activity tracking (automatic)](#j1-activity-tracking-automatic)
- [J2. Audit log](#j2-audit-log)
- [J3. Access control on every request](#j3-access-control-on-every-request)
- [J4. Backup and restore](#j4-backup-and-restore)

**K. Reference**
- [K1. Screen map](#k1-screen-map)
- [K2. Notification matrix](#k2-notification-matrix)
- [K3. Error messages](#k3-error-messages)

---

## How to read each flow

| Heading | Meaning |
| --- | --- |
| **Actor** | Role(s) that can perform the flow |
| **Trigger** | What starts it (a button, a schedule, another flow) |
| **Pre-conditions** | What must already be true |
| **Steps** | What the user does and sees |
| **System actions** | What the server does, in order |
| **Data written** | Collections that change |
| **Notifications** | Who is alerted |
| **Errors / edge cases** | What can go wrong and how it is handled |

---

# A. End-to-end

## A1. The complete lead journey

This is the main business flow from the requirement document (section 5). Every other flow in this document is one step of it, or supports it.

```mermaid
sequenceDiagram
    autonumber
    actor T as Telecaller
    actor M as Manager/Admin
    actor B as BDR
    participant S as CRM
    T->>S: Add lead (D1) — status New
    S-->>S: Duplicate check (D2), Activity "Lead created"
    M->>S: Assign lead to BDR (E1) — status Assigned
    S-->>B: Notification "New lead assigned"
    B->>S: Call prospect, log call (D7) — status Contacted
    alt Prospect interested
        B->>S: Status Interested (D8)
        T->>S: Book appointment (G1) — status Appointment Booked
        S-->>B: Notification "Appointment booked"
        S-->>B: Reminders 60/15 min before (I3)
        B->>S: Record meeting outcome (G5)
        B->>S: Proposal Shared → Negotiation (D8)
        alt Prospect agrees
            B->>S: Convert (H1) — status Converted
            S-->>S: Create Client, cancel open follow-ups
        else Prospect declines
            B->>S: Mark Lost with reason (D9)
        end
    else Needs time
        B->>S: Schedule follow-up (F1) — status Follow-up Required
        S-->>B: Reminder before due time (I3)
    else Not interested
        B->>S: Mark Lost with reason (D9)
    end
```

**Status path of a typical successful lead:**

`New → Assigned → Contacted → Interested → Appointment Booked → Proposal Shared → Negotiation → Converted`

**Where each piece of data ends up:**

| Step | Collection(s) |
| --- | --- |
| Lead added | `leads`, `activities`, `auditlogs`, `counters` |
| Assigned | `leads`, `assignments`, `activities`, `notifications`, `auditlogs` |
| Call logged | `activities`, `leads` (status) |
| Appointment booked | `appointments`, `leads`, `activities`, `notifications` |
| Follow-up scheduled | `followups`, `leads.nextFollowUpAt`, `activities` |
| Converted | `clients`, `leads`, `followups` (cancelled), `activities`, `auditlogs` |
| Lost | `leads`, `followups`/`appointments` (cancelled), `activities`, `auditlogs` |

---

# B. Access

## B1. Login

| | |
| --- | --- |
| **Actor** | All roles |
| **Trigger** | User opens any CRM URL without a valid session |
| **Pre-conditions** | User account exists and `isActive = true` |

**Steps**
1. User is redirected to `/login`.
2. Enters email and password, clicks **Sign in**.
3. On success, lands on `/dashboard` (or the page they originally requested).

**System actions**
1. Lowercase and trim the email; find the user in `users`.
2. Check the login rate limit (5 failed attempts per email/IP in 15 minutes).
3. Compare the password with `passwordHash` using bcrypt.
4. Check `isActive`.
5. Create a JWT session (user id, role, team) in an httpOnly secure cookie, valid 8 hours.
6. Update `users.lastLoginAt`; write `auditlogs` entry with action `login`.

```mermaid
flowchart TD
    A[Submit email + password] --> B{Rate limit<br/>exceeded?}
    B -- Yes --> X1[Show: Too many attempts,<br/>try again in 15 min]
    B -- No --> C{User found and<br/>password matches?}
    C -- No --> X2[Show: Invalid email or password<br/>count failed attempt]
    C -- Yes --> D{isActive?}
    D -- No --> X3[Show: Account disabled,<br/>contact Admin]
    D -- Yes --> E[Create session cookie]
    E --> F[Update lastLoginAt, audit log]
    F --> G[Redirect to dashboard]
```

**Errors / edge cases**
- Wrong email and wrong password show the **same** message, so attackers cannot discover valid emails.
- A user deactivated while logged in is signed out on their next request (J3).

## B2. Logout and session expiry

| | |
| --- | --- |
| **Actor** | All roles |
| **Trigger** | User clicks **Logout** in the profile menu, or the session reaches 8 hours |

**Steps / system actions**
1. Logout clears the session cookie and redirects to `/login`.
2. On expiry, the next page load or API call returns 401; the UI redirects to `/login?expired=1` and shows "Your session has expired, please sign in again".
3. Unsaved form data is kept in the browser for that form, so the user does not lose a half-typed lead.

## B3. Change own password

| | |
| --- | --- |
| **Actor** | All roles |
| **Trigger** | Profile menu → **Change password** |

**Steps**
1. Enter current password, new password, confirm new password.
2. Click **Save**.

**System actions**
1. Verify the current password.
2. Validate the new password: at least 8 characters, contains a letter and a number, not the same as the current one.
3. Save the new bcrypt hash; write `auditlogs` (`update`, field `password` with no values recorded).

**Errors:** wrong current password → "Current password is incorrect"; weak password → field message.

## B4. Admin resets a user's password

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Employees → user → **Reset password** |

**Steps / system actions**
1. Admin confirms the action.
2. System generates a temporary password, shows it once to the Admin, and saves its hash.
3. User is flagged `mustChangePassword = true`; on next login they are forced to B3 before reaching the dashboard.
4. Audit log entry written.

---

# C. Administration

## C1. First-time setup

| | |
| --- | --- |
| **Actor** | System installer, then Admin |
| **Trigger** | Fresh deployment |

**Steps**
1. Installer runs `npm run seed`, which creates:
   - one Admin user (email and temporary password from environment variables),
   - default settings lists (lead sources, industries, services, lost reasons, reminder rules),
   - the `counters` documents.
2. Admin logs in and changes the temporary password (B3).
3. Admin creates teams (C4) and employees (C2).
4. Admin reviews settings lists (C5).
5. Telecallers can now add leads.

**Default settings seeded**

| List | Default values |
| --- | --- |
| Lead sources | Cold Call, Website, Referral, LinkedIn, Email Campaign, Event, Walk-in, Other |
| Industries | IT/Software, Manufacturing, Healthcare, Education, Retail, Finance, Real Estate, Logistics, Other |
| Services | (empty — Admin fills in the company's services) |
| Lost reasons | Not interested, Budget constraints, Chose competitor, No response, Not the decision maker, Timing not right, Invalid contact, Other |

## C2. Create / edit an employee

| | |
| --- | --- |
| **Actor** | Admin (Manager can only view their team) |
| **Trigger** | Employees → **Add employee**, or click an employee → **Edit** |

**Steps**
1. Fill in: name, email, phone, designation, role, team (required for BDR and Telecaller), initial password.
2. Click **Save**.

**System actions**
1. Validate; check email is unique.
2. Generate `employeeCode` from `counters` (e.g. `EMP-0007`).
3. Hash the password; save to `users`.
4. If role is Manager and a team is chosen, set `teams.manager` to this user.
5. Audit log entry.

**Errors / edge cases**
- Email already used → "An employee with this email already exists".
- Changing a BDR's team moves visibility: their leads' `team` field is updated so the new manager sees them; the old manager no longer does. A confirmation dialog shows how many leads are affected.
- Changing role from BDR to another role while they own open leads → Admin is asked to reassign them first (C3, step 2).

## C3. Deactivate an employee (and hand over their leads)

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Employees → user → **Deactivate** |

**Steps**
1. System shows what the employee currently owns: open leads, pending follow-ups, upcoming appointments, clients (as account manager).
2. Admin picks a replacement employee for each group (or one person for all).
3. Admin confirms.

**System actions** (in one transaction)
1. Reassign open leads via the reassignment flow (E3) — creates `assignments` history with reason "Employee deactivated".
2. Move pending follow-ups and upcoming appointments to the new owner.
3. Move clients' `accountManager`.
4. Set `isActive = false`; the user's session stops working on their next request.
5. Notify the new owner(s); write audit log.

**Edge cases:** an employee with nothing assigned is deactivated directly. Deactivated users stay in history and reports with an "(inactive)" label. They are never deleted.

## C4. Create / edit a team

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Employees → Teams tab → **Add team** |

**Steps / system actions**
1. Enter team name, pick a Manager (users with role Manager), optional description.
2. Add members: BDRs and Telecallers (sets `users.team`).
3. Save; audit log entry.

**Edge cases:** a Manager can manage only one team. Removing a member from a team updates their leads' `team` field (same as C2).

## C5. Manage settings lists

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Settings page |

**Steps**
1. Choose a list: Lead Sources, Industries, Services, Lost Reasons.
2. Add, rename, reorder or remove items; click **Save**.
3. Separate tabs: Company Profile (name, logo, timezone) and Reminder Rules (minutes before appointment / follow-up).

**System actions**
1. Save to `settings` by key; audit log entry with before/after.
2. Renaming an item updates existing records that used the old value (e.g. all leads with source "Linkedin" become "LinkedIn"), after a confirmation showing the count.
3. Removing an item does not change existing records; it just disappears from dropdowns.

---

# D. Leads

## D1. Add a lead manually

| | |
| --- | --- |
| **Actor** | All roles (mostly Telecaller) |
| **Trigger** | Leads → **Add lead** |

**Steps**
1. Form fields: Company Name\*, Contact Person\*, Designation, Contact Number\*, Email, Industry (dropdown), Company Website, Location, Lead Source\* (dropdown), Remarks. Admin/Manager also see **Assign to**.
2. As soon as the user leaves the phone or email field, the duplicate check runs (D2) and shows a warning inline.
3. Click **Save** (or **Save & add another**).

**System actions**
1. Validate with Zod: required fields, phone format (10-digit Indian number or with country code), email format, website URL.
2. Normalise phone (digits only, add `91` if 10 digits) and lowercase email.
3. Run the duplicate check again on the server (cannot be skipped).
4. Generate `leadCode` (`LD-000124`) atomically from `counters`.
5. Save to `leads` with `status = new`, `createdBy = current user`.
6. If **Assign to** was filled → continue with E1 in the same request (status becomes Assigned).
7. Write `activities` (type `note`, "Lead created by Priya (Telecaller)") and `auditlogs`.

```mermaid
flowchart TD
    A[Fill lead form] --> B[Leave phone/email field]
    B --> C{Duplicate found?}
    C -- Yes --> W[Inline warning with link<br/>to existing lead]
    W --> A
    C -- No --> D[Click Save]
    D --> E{Server validation<br/>+ duplicate check}
    E -- Fail --> F[Show field errors / 409 duplicate]
    E -- Pass --> G[Generate LD code, save lead<br/>status New]
    G --> H{Assign to filled?}
    H -- Yes --> I[Assignment flow E1<br/>status Assigned]
    H -- No --> J[Stays New, appears in<br/>Unassigned list]
    I --> K[Activity + audit log]
    J --> K
    K --> L[Open lead detail page]
```

**Data written:** `leads`, `counters`, `activities`, `auditlogs` (+ `assignments`, `notifications` if assigned).

**Notifications:** none, unless assigned (then the BDR is notified).

## D2. Duplicate check

| | |
| --- | --- |
| **Actor** | System (inside D1, D3, D6) |
| **Rule** | A phone number or email can belong to only one lead that is not deleted |

**How it works**
1. Normalise the phone and email.
2. Search `leads` where `isDeleted = false` and (`phone` matches OR `email` matches).
3. Also enforced by the partial unique indexes on `leads.phone` and `leads.email`, so two people saving at the same moment cannot create a duplicate.

**What the user sees**

| User can see the existing lead? | Message |
| --- | --- |
| Yes | "This contact already exists: LD-000087 Acme Logistics (status Contacted, assigned to Arun). [Open lead]" |
| No (another team's lead) | "This contact already exists in the CRM and is handled by another team. Contact your Manager." — no details shown |

**Edge cases**
- Matching a **Lost** lead: the user is offered **Reopen lead** (Admin/Manager) instead of creating a new one, so history is kept.
- Matching a **Converted** lead: message says the contact is already a client (CL-000012).
- Same company, different contact person and phone: allowed (companies often have several contacts).

## D3. Import leads from Excel/CSV

| | |
| --- | --- |
| **Actor** | Admin, Manager |
| **Trigger** | Leads → **Import** |

**Steps**
1. Click **Download template** — an `.xlsx` with columns: Company Name, Contact Person, Designation, Contact Number, Email, Industry, Website, Location, Lead Source, Assigned Employee Email, Remarks.
2. Fill and upload the file (`.xlsx`, `.xls` or `.csv`; max 5 MB, 5,000 rows).
3. **Column mapping** screen: the system auto-matches headers; the user fixes any unmatched ones.
4. **Preview** screen shows three tabs with counts:
   - **Valid** — will be imported
   - **Duplicates** — phone/email already in the CRM, or repeated within the file
   - **Errors** — missing required field, bad phone/email, unknown source/industry, unknown assignee email
5. Click **Import N valid rows**.
6. **Result** screen: inserted / skipped / failed counts, **Download error report** (CSV with row number and reason).

**System actions**
1. Parse with SheetJS on the server; create an `importjobs` record (`processing`).
2. Validate and normalise every row; check duplicates against the DB and within the file.
3. Unknown source/industry values: shown as errors, with an option **Add to settings and retry** (Admin only).
4. Insert valid rows in batches of 500, each with its own `leadCode`.
5. Rows with an assignee email → status Assigned, `assignments` record, one summary notification per assignee ("25 new leads assigned to you").
6. Update `importjobs` with counts and errors (`completed`); one `activities` entry per lead ("Imported from leads_nov.xlsx"); one `auditlogs` entry for the import.

```mermaid
flowchart LR
    A[Upload file] --> B[Parse + map columns]
    B --> C[Validate rows]
    C --> D[Preview:<br/>Valid / Duplicates / Errors]
    D --> E[Confirm import]
    E --> F[Insert valid rows<br/>in batches]
    F --> G[Assign if assignee given<br/>+ notify]
    G --> H[Result + error report]
```

**Edge cases:** an empty file or wrong format → "No rows found. Use the template."; closing the browser after confirming does not stop the import — the result is visible later under Leads → Import history.

## D4. Search and filter leads

| | |
| --- | --- |
| **Actor** | All roles (results limited to what they can see) |
| **Trigger** | Leads page |

**Steps**
1. **Search box** — type company name, contact person, phone or email (partial match; at least 2 characters).
2. **Filters panel** — Status (multi-select), Assigned Employee, Lead Source, Industry, Created date range, Next follow-up date range, Team (Admin only).
3. **Quick tabs** — All · New/Unassigned · My leads · Follow-up due today · Converted · Lost.
4. Sort by any column; 25 rows per page.
5. Select rows → bulk actions: **Assign** (Admin/Manager), **Export selected**.

**System actions**
1. Build the query: role scope (J3) + search + filters.
2. Search uses the text index for words and a prefix match on normalised phone for numbers.
3. Return `{ data, total, page, limit }`.
4. Filters are kept in the URL (e.g. `/leads?status=contacted&source=Referral`), so a filtered view can be bookmarked or shared.

**Edge cases:** no results → "No leads match these filters. [Clear filters]".

## D5. View a lead (lead detail page)

| | |
| --- | --- |
| **Actor** | Anyone who can see the lead |
| **Trigger** | Click a lead in any list, notification or search |

**Page layout**

| Area | Content |
| --- | --- |
| Header | Lead code, company, contact, status badge, assigned BDR, buttons: **Edit**, **Change status**, **Assign**, **Convert**, **Mark Lost** (shown by permission) |
| Left panel | All lead fields, deal value, created by / date, source |
| Centre — Timeline | All activities newest first, filter by type (calls, emails, meetings, notes, status changes, follow-ups, assignments) |
| Centre — Log box | Quick form to log a call/email/meeting/note (D7) |
| Right panel | Upcoming follow-ups (F1), appointments (G1), assignment history (E3) |

**Edge cases:** opening a lead the user cannot see (e.g. an old link after reassignment) → "You don't have access to this lead".

## D6. Edit lead details

| | |
| --- | --- |
| **Actor** | Admin (all), Manager (team), BDR (assigned), Telecaller (own, only while status is New) |
| **Trigger** | Lead detail → **Edit** |

**Steps / system actions**
1. Same form as D1, pre-filled. Status and assignee are **not** edited here (they have their own flows D8, E3).
2. On save: validate, re-run duplicate check if phone/email changed, save.
3. `auditlogs` stores each changed field `{ from, to }`; `activities` gets a short entry ("Updated phone, email").

**Edge cases:** two users editing the same lead → the second save is checked against `updatedAt`; if the lead changed in between, the user sees "This lead was updated by Arun at 3:42 PM. [Reload] [Overwrite]".

## D7. Log an interaction (call, email, meeting, note)

| | |
| --- | --- |
| **Actor** | Anyone who can edit the lead (BDR and Telecaller mostly) |
| **Trigger** | Lead detail → Log box, or the **Log call** button in follow-up / lead lists |

**Steps**
1. Pick type: **Call**, **Email**, **Meeting**, **Note**.
2. For a call, pick an outcome: Connected, No answer, Busy, Wrong number, Call back later, Not interested.
3. Write a description; date/time defaults to now (can be set to earlier today).
4. Optional checkboxes: **Update status to…**, **Schedule follow-up** (opens F1), **Book appointment** (opens G1).
5. Click **Save**.

**System actions**
1. Save to `activities` with `user`, `occurredAt`, `type`, `meta.outcome`.
2. If this is the first call/email logged and status is New or Assigned → status becomes **Contacted** automatically (with its own status-change activity).
3. Outcome "Wrong number" → suggests marking the lead Lost with reason "Invalid contact".
4. Outcome "Not interested" → opens the Mark Lost dialog (D9).
5. Outcome "Call back later" → opens Schedule follow-up (F1) pre-filled with type Call.

**Data written:** `activities`, possibly `leads` (status), `followups`, `appointments`.

## D8. Change lead status

| | |
| --- | --- |
| **Actor** | Admin, Manager (team), BDR (assigned), Telecaller (own, up to Appointment Booked) |
| **Trigger** | Lead detail → **Change status**, or status dropdown in the list |

**Steps**
1. Choose the new status. Required extra input depends on the target:

| Target status | Extra input asked |
| --- | --- |
| Assigned | Opens Assign dialog (E1) |
| Appointment Booked | Opens Book Appointment (G1) — status is set when the appointment is saved |
| Follow-up Required | Opens Schedule Follow-up (F1) |
| Proposal Shared | Optional deal value and proposal note |
| Negotiation | Optional deal value |
| Converted | Opens Convert dialog (H1) |
| Lost | Opens Mark Lost dialog (D9) |
| Others | Optional remark |

2. Confirm.

**System actions**
1. Check permission and the rules: Converted/Lost leads can only change via D10; Telecaller cannot go past Appointment Booked.
2. Update `leads.status`.
3. Write `activities` (type `status_change`, `meta: { from, to }`, remark) and `auditlogs`.

## D9. Mark a lead as Lost

| | |
| --- | --- |
| **Actor** | Admin, Manager (team), BDR (assigned) |
| **Trigger** | **Mark Lost** button, status change to Lost, or call outcome "Not interested" |

**Steps**
1. Dialog: **Lost reason\*** (dropdown from settings) and **Note**.
2. Dialog lists what will be cancelled: N pending follow-ups, N upcoming appointments.
3. Confirm.

**System actions** (one transaction)
1. Set `status = lost`, `lostReason`, `lostNote`.
2. Set pending `followups` → `cancelled`; upcoming `appointments` → `cancelled` with remark "Lead marked Lost".
3. Clear `nextFollowUpAt`.
4. Activity and audit log entries.
5. Notify the BDR of any cancelled appointment if someone else marked it Lost.

**Result:** the lead leaves active lists; it shows under the **Lost** tab and in the Lost Leads report grouped by reason.

## D10. Reopen a Lost or Converted lead

| | |
| --- | --- |
| **Actor** | Admin (Manager for Lost leads in their team) |
| **Trigger** | Lead detail → **Reopen** |

**Steps / system actions**
1. Choose the status to reopen to (default Contacted) and give a reason.
2. **Lost → reopen:** clears `lostReason`, sets the new status, keeps assignee (or asks for one if they are inactive).
3. **Converted → reopen:** Admin only; asks whether to set the linked client to Inactive. The client record is never deleted.
4. Activity "Reopened by Admin: reason…" and audit log.

## D11. Delete a lead

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Lead detail → menu → **Delete** |

**Steps / system actions**
1. Confirmation dialog: type the lead code to confirm.
2. Soft delete: `isDeleted = true`. Its follow-ups and appointments are cancelled.
3. The lead disappears from all lists and reports, and its phone/email become free for a new lead.
4. Admin can see deleted leads under Leads → filter **Deleted** and **Restore** them (restore fails if a new lead now uses the same phone/email).

---

# E. Assignment

## E1. Assign a lead

| | |
| --- | --- |
| **Actor** | Admin (any employee), Manager (employees in their team) |
| **Trigger** | Lead detail → **Assign**, Lead Assignment page, or **Assign to** field in D1 |
| **Pre-conditions** | Lead is not Converted/Lost; target employee is an active BDR (Telecaller allowed too, if Admin enables it in settings) |

**Steps**
1. Pick the employee from a dropdown that shows each person's current open-lead count (helps balance work).
2. Optional note.
3. Click **Assign**.

**System actions** (one transaction)
1. Set `leads.assignedTo`, `assignedAt`, `team` (from the employee's team).
2. If status is New → set to **Assigned**.
3. Insert `assignments` record (`fromUser` empty, `toUser`, `assignedBy`, `assignedAt`, note).
4. Write `activities` (type `assignment`) and `auditlogs`.
5. Create `notifications` for the BDR: "New lead assigned: Acme Logistics (LD-000123)" with a link.

```mermaid
sequenceDiagram
    actor M as Manager
    participant S as CRM
    participant DB as MongoDB
    actor B as BDR
    M->>S: Assign LD-000123 to Arun
    S->>S: Check permission (same team?)
    S->>DB: Transaction: update lead, insert assignment,<br/>insert activity, audit
    S->>DB: Insert notification for Arun
    S-->>M: Assigned ✓
    B->>S: Bell polls (60 s)
    S-->>B: "New lead assigned: Acme Logistics"
```

## E2. Bulk assign leads

| | |
| --- | --- |
| **Actor** | Admin, Manager |
| **Trigger** | Leads list or Lead Assignment page → select rows → **Assign** |

**Steps**
1. Select up to 500 leads (checkboxes, or **Select all matching filter**).
2. Choose the mode:
   - **One employee** — all go to the same person.
   - **Distribute equally** — pick several employees; leads are shared round-robin, starting with whoever has the fewest open leads.
3. Preview shows how many each person will get; confirm.

**System actions**
1. Same as E1 for each lead, in a single transaction per batch of 100.
2. Leads already Converted/Lost in the selection are skipped and listed in the result.
3. **One** summary notification per employee ("12 new leads assigned to you"), not one per lead.

## E3. Reassign a lead

| | |
| --- | --- |
| **Actor** | Admin, Manager (within team) |
| **Trigger** | Lead detail → **Reassign**, or bulk select → **Reassign** |

**Steps**
1. Pick the new employee; **Reason\*** (e.g. "BDR on leave", "Load balancing", "Employee deactivated").
2. Choose whether pending follow-ups and upcoming appointments move to the new person too (default: yes).
3. Confirm.

**System actions**
1. Update `leads.assignedTo`, `assignedAt`, `team`; status is unchanged.
2. Insert `assignments` record with `fromUser`, `toUser`, reason.
3. Move pending `followups.assignedTo` and upcoming `appointments.assignedBdr` if chosen.
4. Activity and audit log.
5. Notify **both**: new owner ("Lead reassigned to you from Arun") and old owner ("LD-000123 was reassigned to Meena").

**Edge cases:** a Manager cannot reassign to someone outside their team — they must ask the Admin. After reassignment, the old BDR loses access to the lead (unless they are its account manager as a client).

## E4. View employee-wise allocation

| | |
| --- | --- |
| **Actor** | Admin (all), Manager (team) |
| **Trigger** | Lead Assignment page |

**What it shows**

| Employee | New/Assigned | Contacted | Interested | Appt. Booked | Follow-up | Proposal | Negotiation | Total open | Converted (month) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| *one row per BDR* | counts | … | … | … | … | … | … | sum | count |

- Click any number → the Leads list filtered to that employee and status.
- Left side: **Unassigned leads** queue (status New, no assignee), oldest first, with checkboxes for E1/E2.
- Filter by date range of assignment, team.

---

# F. Follow-ups

## F1. Schedule a follow-up

| | |
| --- | --- |
| **Actor** | Anyone who can edit the lead |
| **Trigger** | Lead detail → **Schedule follow-up**, status → Follow-up Required, call outcome "Call back later", or after an appointment No Show |

**Steps**
1. Fields: Lead (pre-filled), Assigned Employee (defaults to lead's BDR), Date\*, Time\*, Type\* (Call / Email / Meeting), Notes.
2. Click **Save**.

**System actions**
1. Validate: date/time must be in the future.
2. Generate `followUpCode`; save to `followups` with `status = pending`.
3. Recalculate `leads.nextFollowUpAt` = earliest pending follow-up.
4. If triggered from a status change → lead status Follow-up Required.
5. Activity entry ("Follow-up scheduled for 29 Nov 11:30 AM — Call").
6. If assigned to someone other than the creator → notification to the assignee.

**Edge cases:** the assignee already has a follow-up within 15 minutes of that time → soft warning "Arun has another follow-up at 11:30" (save still allowed).

## F2. Work today's follow-up list

| | |
| --- | --- |
| **Actor** | BDR, Telecaller (own); Manager (team); Admin (all) |
| **Trigger** | Follow-ups page (default tab **Today**), or dashboard widget |

**Tabs**

| Tab | Shows |
| --- | --- |
| Today | Pending, due today, sorted by time |
| Overdue | Pending/Missed, due before now (red badge with count) |
| Upcoming | Pending, due after today |
| Completed | Done, newest first |
| All | Everything, with filters (employee, type, status, date range) |

Each row: time, lead (company + contact, click to open), type icon, notes, and actions **Complete**, **Reschedule**, **Cancel**, plus a **Call** link (`tel:`) for phones.

## F3. Complete a follow-up

| | |
| --- | --- |
| **Actor** | Follow-up assignee, Manager, Admin |
| **Trigger** | **Complete** button in the list or on the lead page |

**Steps**
1. Dialog: **Outcome\*** (free text), optional **Update lead status**, optional **Schedule next follow-up** (checked by default if status stays Follow-up Required).
2. Confirm.

**System actions**
1. Set `status = completed`, `outcome`, `completedAt`.
2. Write activity (type `follow_up`, with outcome) — this also counts as an interaction (call/email/meeting by type).
3. Recalculate `leads.nextFollowUpAt`.
4. If "Schedule next" → opens F1 pre-filled.

```mermaid
flowchart TD
    A[Click Complete] --> B[Enter outcome]
    B --> C{Update lead status?}
    C -- Yes --> D[Status change D8]
    C -- No --> E[Keep status]
    D --> F{Schedule next<br/>follow-up?}
    E --> F
    F -- Yes --> G[F1 pre-filled]
    F -- No --> H[Done — removed from Today list]
    G --> H
```

## F4. Reschedule or cancel a follow-up

| | |
| --- | --- |
| **Actor** | Follow-up assignee, Manager, Admin |

**Reschedule:** pick new date/time + reason → update `dueAt`, reset `reminderSent = false`, keep the old time in the activity entry ("Follow-up moved from 28 Nov 3 PM to 29 Nov 11 AM: client travelling"). If it was Missed, it becomes Pending again.

**Cancel:** reason required → `status = cancelled`, activity entry, `nextFollowUpAt` recalculated.

## F5. Overdue follow-ups

| | |
| --- | --- |
| **Actor** | System (reminder job I3), then the user |
| **Trigger** | A pending follow-up's due time passes without being completed |

**What happens**
1. 30 minutes before due → notification "Follow-up due at 11:30: Acme Logistics (Call)".
2. When the due time has passed by 1 hour and it's still pending → `status = missed`; notification to the assignee "Overdue follow-up" and to their Manager (one daily digest per manager, not one per follow-up).
3. It appears in the **Overdue** tab and the dashboard "Follow-ups Pending" counter, highlighted red.
4. The user can still **Complete** (recorded as completed late — the report shows both completed and late counts) or **Reschedule** it.

---

# G. Appointments

## G1. Book an appointment (telecaller)

| | |
| --- | --- |
| **Actor** | Telecaller (mainly), BDR, Manager, Admin |
| **Trigger** | Lead detail → **Book appointment**, status → Appointment Booked, or Appointments → **New** (then pick a lead) |
| **Pre-conditions** | Lead is open (not Converted/Lost) |

**Steps**
1. Fields: Lead (company + contact copied in), Date\*, Time\*, Duration (default 30 min), Assigned BDR\* (defaults to lead's BDR), Mode\* (Online / Offline), Meeting Link (required if Online) or Location (required if Offline), Remarks.
2. While picking the BDR and time, the form shows that BDR's appointments for the day, so double-booking is visible.
3. Click **Book**.

**System actions**
1. Validate: time in the future; link or location present; BDR active.
2. Check the BDR's calendar for an overlapping appointment → warning "Arun already has a meeting 11:00–11:30" (Manager/Admin can override; Telecaller must pick another time).
3. Generate `appointmentCode`; save with `status = scheduled`, `bookedBy = current user`.
4. Lead status → **Appointment Booked**.
5. If the lead had no assignee → it is assigned to the chosen BDR (E1 runs).
6. Activity entries on the lead (appointment booked + status change).
7. Notification to the BDR: "Appointment booked: Acme Logistics, 29 Nov 11:00 AM (Online) by Priya".

```mermaid
sequenceDiagram
    actor T as Telecaller
    participant S as CRM
    actor B as BDR
    T->>S: Book appointment for LD-000123
    S->>S: Validate, check BDR calendar overlap
    alt Overlap
        S-->>T: Warning — choose another slot
    else Free
        S->>S: Save AP-000045 (Scheduled)<br/>Lead → Appointment Booked
        S-->>B: Notification "Appointment booked"
        S-->>T: Booked ✓
    end
    Note over S,B: Reminder job: 60 min and 15 min before (I3)
```

## G2. Confirm an appointment

| | |
| --- | --- |
| **Actor** | Telecaller who booked it, assigned BDR, Manager, Admin |
| **Trigger** | Appointment → **Mark confirmed** (after the prospect confirms by call/WhatsApp) |

**System actions:** `status = confirmed`; activity entry "Appointment confirmed by Priya". Only Scheduled or Rescheduled appointments can be confirmed.

## G3. Reschedule an appointment

| | |
| --- | --- |
| **Actor** | Booker, assigned BDR, Manager, Admin |
| **Trigger** | Appointment → **Reschedule** |

**Steps**
1. Pick new date/time (and optionally a different BDR, mode, link/location); **Reason\***.
2. Confirm.

**System actions**
1. Push `{ from, to, by, at, reason }` onto `rescheduleHistory`.
2. Update `scheduledAt` (and other changed fields); `status = rescheduled`.
3. Reset reminder flags so new reminders fire for the new time.
4. Activity entry with old and new times.
5. Notification to the BDR and the booker: "Appointment rescheduled: Acme Logistics moved to 2 Dec 3:00 PM". If the BDR changed, both old and new BDR are notified.

**Edge cases:** rescheduled 3+ times → a "Rescheduled 3×" badge is shown so managers can spot stalling prospects.

## G4. Cancel an appointment

| | |
| --- | --- |
| **Actor** | Booker, assigned BDR, Manager, Admin |

**Steps / system actions**
1. Reason required (e.g. "Prospect cancelled", "Requirement on hold").
2. `status = cancelled`; remark saved; activity entry; BDR notified (if someone else cancelled).
3. Prompt: "Update lead status?" — suggested Follow-up Required (opens F1) or Lost (opens D9). If the user skips, the lead goes back to its previous status (stored in the activity).

## G5. Record the meeting outcome (complete)

| | |
| --- | --- |
| **Actor** | Assigned BDR, Manager, Admin |
| **Trigger** | Appointment → **Complete**; the appointment also shows a "Needs outcome" badge if its time has passed and no outcome is recorded |

**Steps**
1. **Meeting remarks\*** (what was discussed).
2. **Next step\*** — one of:
   - Proposal to be shared → lead status Proposal Shared (deal value optional)
   - Needs follow-up → schedule follow-up (F1)
   - Negotiation → lead status Negotiation
   - Agreed → Convert (H1)
   - Not interested → Mark Lost (D9)
3. Confirm.

**System actions**
1. `status = completed`, `remarks` saved.
2. Activity type `meeting` with remarks on the lead.
3. Runs the chosen next-step flow.

```mermaid
flowchart TD
    A[Meeting held] --> B[BDR clicks Complete<br/>enters remarks]
    B --> C{Next step}
    C -- Proposal --> D[Lead → Proposal Shared]
    C -- Follow-up --> E[F1 Schedule follow-up]
    C -- Negotiation --> F[Lead → Negotiation]
    C -- Agreed --> G[H1 Convert to client]
    C -- Not interested --> H[D9 Mark Lost]
```

## G6. No Show

| | |
| --- | --- |
| **Actor** | Assigned BDR, Manager, Admin |
| **Trigger** | Appointment → **No show** (prospect did not attend) |

**System actions**
1. `status = no_show`; activity entry.
2. Prompt to **Reschedule** (G3) or **Schedule follow-up** (F1, type Call, due tomorrow by default).
3. Counted in the Appointments report as a no-show (affects the telecaller's "appointment show rate").

## G7. Appointment calendar

| | |
| --- | --- |
| **Actor** | All roles (scoped) |
| **Trigger** | Appointments page |

- **Views:** Day / Week / Month calendar, plus a List view with filters (status, BDR, mode, date range, booked by).
- **Colours by status:** Scheduled (blue), Confirmed (green), Completed (grey), Rescheduled (amber), Cancelled (strikethrough), No Show (red).
- Click an appointment → side panel with details, the meeting link (opens in a new tab), and actions G2–G6.
- BDRs see their own calendar; Telecallers see appointments they booked; Managers can switch between team members.

---

# H. Conversion and clients

## H1. Convert a lead to a client

| | |
| --- | --- |
| **Actor** | Admin, Manager (team), assigned BDR |
| **Trigger** | **Convert** button, status → Converted, or meeting outcome "Agreed" |
| **Pre-conditions** | Lead is not already Converted or Lost |

**Steps**
1. Dialog pre-filled from the lead: Company Name, Contact Person, Email, Contact Number, Industry.
2. User adds: Address, Services Provided\* (multi-select from settings), Agreement Start Date\*, Contract Value, Account Manager\* (defaults to the BDR), Remarks.
3. Click **Convert**.

**System actions** (one MongoDB transaction — all or nothing)
1. Generate `clientCode` (`CL-000013`); insert into `clients` with `status = active` and `lead` link.
2. Update lead: `status = converted`, `convertedAt`, `client`, `dealValue` (= contract value if not set).
3. Cancel pending follow-ups and upcoming appointments for the lead.
4. Activity on the lead ("Converted to client CL-000013") and the first client activity.
5. Audit log entries for both records.
6. Notification to the account manager (if not the person converting) and to the team Manager: "🎉 Acme Logistics converted by Arun".

```mermaid
sequenceDiagram
    actor B as BDR
    participant S as CRM
    participant DB as MongoDB
    B->>S: Convert LD-000123 (services, start date, value)
    S->>DB: START TRANSACTION
    S->>DB: Insert client CL-000013
    S->>DB: Update lead → Converted, link client
    S->>DB: Cancel open follow-ups / appointments
    S->>DB: Insert activities + audit logs
    S->>DB: COMMIT
    S-->>B: Open client page CL-000013
    S-->>S: Notify Manager + account manager
```

**Result:** the user is taken to the new client page. The lead stays read-only (Converted) with a link to the client; the client page shows the lead's full history.

**Edge cases:** if anything fails, the transaction rolls back and nothing is changed ("Conversion failed, please try again").

## H2. View and edit a client

| | |
| --- | --- |
| **Actor** | Admin (all), Manager (team), account manager (own) |
| **Trigger** | Clients page → click a client |

**Clients list:** search by company, contact, phone, email; filter by status, account manager, industry, service, agreement start date range.

**Client page**

| Area | Content |
| --- | --- |
| Header | Client code, company, status badge, account manager, **Edit**, **Change status** |
| Details | All client fields, services, agreement start date, contract value |
| Timeline | Full history: all lead activities from before conversion + client activities after |
| Log box | Log a call/email/meeting/note against the client (D7 works the same way) |
| Origin | Link to the original lead, who sourced it (telecaller), who converted it (BDR), days from lead to client |

**Edit:** same rules as D6 — audit log stores changed fields; activity entry written.

## H3. Change client status

| | |
| --- | --- |
| **Actor** | Admin, Manager (team), account manager |

**Steps / system actions**
1. Choose Active / Inactive / On Hold / Completed; a reason is required for anything other than Active.
2. Update `clients.status`; activity (`status_change`) and audit log.

## H4. Change account manager

| | |
| --- | --- |
| **Actor** | Admin, Manager (within team) |

**System actions:** update `accountManager`; activity entry; notify old and new account managers.

---

# I. Dashboard, notifications, reports

## I1. Dashboard (per role)

| | |
| --- | --- |
| **Actor** | All roles |
| **Trigger** | Home page after login |

**Layout**
1. **Date range** selector (Today, This week, This month (default), Last month, Custom).
2. **8 metric cards** (from the requirement doc), each clickable → opens the filtered list:

| Card | Calculation (within the date range and the user's scope) |
| --- | --- |
| Total Leads | Leads created |
| New Leads | Leads with status New |
| Assigned Leads | Leads assigned (by `assignedAt`) |
| Contacted Leads | Leads that reached Contacted or beyond |
| Appointments Booked | Appointments created |
| Follow-ups Pending | Pending + missed follow-ups, as of now |
| Converted Leads | Leads converted (by `convertedAt`) |
| Lost Leads | Leads marked Lost |

3. **Widgets**
   - Today's scheduled appointments (time, company, BDR, mode, link)
   - Upcoming follow-ups (next 7 days) with overdue count in red
   - Recent lead activities (last 20 events)
   - Employee-wise performance table (Admin/Manager only)
   - Monthly lead conversion chart — leads created vs converted per month, last 12 months
   - Lead status funnel (count per status)

**What each role sees**

| Widget | Admin | Manager | BDR | Telecaller |
| --- | --- | --- | --- | --- |
| Metric cards | Company | Team | Own leads | Leads they created / appointments they booked |
| Today's appointments | All | Team | Own | Booked by me |
| Upcoming follow-ups | All | Team | Own | Own |
| Recent activities | All | Team | Own leads | Own leads |
| Employee performance | All employees | Team members | — | — |
| Conversion chart | Company | Team | Own | Leads they created |

**System actions:** one API call per widget group (`/dashboard/summary`, `/dashboard/today`, `/dashboard/performance`, `/dashboard/conversion-trend`), each an aggregation scoped by role; refreshed every 2 minutes while the page is open.

## I2. Notifications (bell)

| | |
| --- | --- |
| **Actor** | All roles |
| **Trigger** | Bell icon in the header |

**Steps**
1. Bell shows the unread count (polled every 60 seconds).
2. Click → dropdown with the latest 20 notifications, newest first, unread in bold.
3. Click a notification → it is marked read and opens the linked lead / appointment / follow-up.
4. **Mark all as read**; **View all** → full notifications page with filters by type.
5. The dashboard also shows a banner for urgent items: overdue follow-ups and appointments starting within 15 minutes.

**Data:** `notifications` (auto-deleted after 90 days).

## I3. Reminder job (background)

| | |
| --- | --- |
| **Actor** | System |
| **Trigger** | Cron calls `POST /api/cron/reminders` every 5 minutes with a secret key |

**What it does each run**

| Check | Condition | Action |
| --- | --- | --- |
| Appointment reminder 1 | Scheduled/Confirmed/Rescheduled, starts in ≤ 60 min, not yet reminded | Notify BDR (+ booker) |
| Appointment reminder 2 | Starts in ≤ 15 min, not yet reminded | Notify BDR |
| Appointment needs outcome | Ended > 2 hours ago, still not Completed/Cancelled/No Show | Notify BDR "Record outcome for…" (once) |
| Follow-up due | Pending, due in ≤ 30 min, `reminderSent = false` | Notify assignee; set `reminderSent` |
| Follow-up overdue | Pending, due > 1 hour ago | Set `missed`; notify assignee |
| Manager digest | Once a day at 9:00 AM | Each manager gets "Team has N overdue follow-ups" |

```mermaid
flowchart LR
    C[Cron every 5 min] --> J[/api/cron/reminders/]
    J --> A[Find due appointment reminders]
    J --> F[Find due / overdue follow-ups]
    A --> N[Insert notifications<br/>with dedupeKey]
    F --> M[Mark missed]
    F --> N
    N --> U[Users see them<br/>on next bell poll]
```

**Safety:** each notification has a `dedupeKey` such as `appt:AP-000045:60` — if the job runs twice, the unique index stops a second copy. Reminder minutes come from Settings → Reminder Rules.

## I4. Run a report

| | |
| --- | --- |
| **Actor** | Admin (all data), Manager (team data) |
| **Trigger** | Reports page → pick a report |

**Steps**
1. Choose the report from the list.
2. Set filters: date range\* (default this month), team, employee, lead source.
3. View: summary numbers at the top, a chart, and a detail table below.

**Reports available**

| Report | Shows | Chart |
| --- | --- | --- |
| Total Leads Generated | Leads created per day/week/month, by source | Line by period, bars by source |
| Leads Assigned Employee-wise | Leads assigned per employee and current status split | Stacked bars |
| Leads Contacted | Leads moved to Contacted, by employee; avg. time from assignment to first contact | Bars |
| Appointments Booked | Booked per telecaller and per BDR | Bars |
| Appointments Completed | Completed vs cancelled vs no-show, show rate % | Stacked bars |
| Lead Conversion Rate | Converted ÷ created, by employee, source, month | Line |
| Lost Leads | Lost count by reason and by employee | Bars |
| Pending Follow-ups | Pending and overdue per employee, ageing (0–1, 2–3, 4–7, 7+ days) | Bars |
| Employee Performance | Per employee: leads handled, calls logged, appointments, follow-ups done/missed, conversions, deal value | Table |
| Weekly / Monthly Sales | Conversions and total contract value per week/month | Bars + line |

**System actions:** `GET /api/reports/:type` runs a MongoDB aggregation on indexed fields with the role scope applied.

## I5. Export a report to Excel/CSV

| | |
| --- | --- |
| **Actor** | Admin, Manager |
| **Trigger** | **Export** button on any report or on the Leads / Follow-ups / Appointments / Clients lists |

**Steps / system actions**
1. Choose **Excel (.xlsx)** or **CSV**.
2. Server runs the same query with the same filters and builds the file with SheetJS. Excel files get a summary sheet + a detail sheet, with the filters written at the top.
3. File downloads as e.g. `conversion-rate_2026-11-01_to_2026-11-30.xlsx`.
4. `auditlogs` entry with action `export`, report type, filters and row count (exports of customer data are tracked).

**Limits:** up to 50,000 rows per export; above that the user is asked to narrow the date range.

---

# J. System and audit

## J1. Activity tracking (automatic)

Every action on a lead or client creates a timeline entry with **employee, date, time and description**, as the requirement doc requires.

| Event | Activity type | Created by |
| --- | --- | --- |
| Lead created / imported | `note` | D1, D3 |
| Call / email / meeting / note logged | `call` / `email` / `meeting` / `note` | D7 |
| Status changed | `status_change` (`meta: from, to`) | D8, D9, D10, H1 |
| Assigned / reassigned | `assignment` | E1, E2, E3 |
| Follow-up scheduled / completed / rescheduled / cancelled / missed | `follow_up` | F1–F5 |
| Appointment booked / confirmed / rescheduled / cancelled / completed / no-show | `appointment` | G1–G6 |
| Converted | `status_change` + client link | H1 |
| Details edited | `note` (fields changed) | D6, H2 |

Users cannot edit or delete activities. A wrong note can be corrected by adding a new note.

## J2. Audit log

| | |
| --- | --- |
| **Actor** | Admin |
| **Trigger** | Settings → **Audit log** |

- Every create, update, delete, login, import and export is recorded with user, time, IP, the record, and the exact field changes (`{ field: { from, to } }`).
- Filters: user, action, collection, date range, record code (e.g. `LD-000123`).
- Read-only; cannot be changed from the UI.
- Difference from activities: **activities** are the business timeline that sales staff read; the **audit log** is the technical record of every change, for the Admin.

## J3. Access control on every request

This runs on every page load and API call, so a user can never see or change data outside their role, even by typing a URL.

```mermaid
flowchart TD
    R[Request] --> A{Valid session?}
    A -- No --> X1[401 → redirect to login]
    A -- Yes --> B{User still active?}
    B -- No --> X2[Sign out → login]
    B -- Yes --> C{Role allowed this action?<br/>permission matrix}
    C -- No --> X3[403 Forbidden]
    C -- Yes --> D[Add scope filter<br/>Admin: none · Manager: team<br/>BDR: assignedTo me · Telecaller: createdBy me]
    D --> E{Record found<br/>within scope?}
    E -- No --> X4[404 Not found]
    E -- Yes --> F[Validate input → run action]
    F --> G[Write activity + audit log]
```

A record outside the user's scope returns 404 (not 403), so the system does not reveal that it exists.

## J4. Backup and restore

| | |
| --- | --- |
| **Actor** | Admin / system operator |

**Backup**
- **Atlas paid tier:** automatic daily snapshots.
- **Atlas free tier or self-hosted:** a scheduled job runs `mongodump` daily at 2:00 AM, compresses the dump, and uploads it to cloud storage (e.g. Google Drive / S3); keeps 30 daily + 12 monthly copies.

**Restore**
1. Put the app in maintenance mode (a banner; logins blocked).
2. Run `mongorestore` from the chosen backup into the database.
3. Check counts on the dashboard; turn maintenance mode off.
4. Steps documented in the deployment guide (Phase 7), with a restore test once per quarter.

---

# K. Reference

## K1. Screen map

```mermaid
flowchart TD
    L[Login] --> D[Dashboard]
    D --> LE[Leads]
    D --> AS[Lead Assignment]
    D --> FU[Follow-ups]
    D --> AP[Appointments]
    D --> CL[Clients]
    D --> RE[Reports]
    D --> EM[Employee Management]
    D --> SE[Settings]
    LE --> LN[Add lead]
    LE --> LI[Import]
    LE --> LD[Lead detail]
    LD --> LC[Convert dialog]
    LC --> CD[Client detail]
    CL --> CD
    AP --> CAL[Calendar / List]
    EM --> TM[Teams]
    SE --> AU[Audit log]
```

| Menu item | Admin | Manager | BDR | Telecaller |
| --- | --- | --- | --- | --- |
| Dashboard | ✓ | ✓ | ✓ | ✓ |
| Leads | ✓ | ✓ | ✓ | ✓ |
| Lead Assignment | ✓ | ✓ | — | — |
| Follow-ups | ✓ | ✓ | ✓ | ✓ |
| Appointments | ✓ | ✓ | ✓ | ✓ |
| Clients | ✓ | ✓ | ✓ | — |
| Reports | ✓ | ✓ | — | — |
| Employee Management | ✓ | ✓ (view team) | — | — |
| Settings | ✓ | — | — | — |

## K2. Notification matrix

| Event | Recipient(s) | When | Flow |
| --- | --- | --- | --- |
| Lead assigned | New BDR | Immediately | E1, E2 |
| Lead reassigned | New and old BDR | Immediately | E3 |
| Leads imported with assignee | Each assignee (one summary) | After import | D3 |
| Follow-up assigned by someone else | Assignee | Immediately | F1 |
| Follow-up due | Assignee | 30 min before | I3 |
| Follow-up overdue | Assignee; Manager (daily digest) | 1 h after due; 9 AM | I3 |
| Appointment booked | Assigned BDR | Immediately | G1 |
| Appointment upcoming | BDR (+ booker at 60 min) | 60 and 15 min before | I3 |
| Appointment rescheduled | BDR and booker | Immediately | G3 |
| Appointment cancelled | BDR (if someone else cancelled) | Immediately | G4 |
| Appointment needs outcome | BDR | 2 h after end time | I3 |
| Lead converted | Team Manager, account manager | Immediately | H1 |
| Account manager changed | Old and new account manager | Immediately | H4 |
| Ownership moved on deactivation | New owner(s) | Immediately | C3 |

## K3. Error messages

| Situation | HTTP | Message shown |
| --- | --- | --- |
| Wrong login | 401 | Invalid email or password |
| Too many login attempts | 429 | Too many attempts. Try again in 15 minutes |
| Account disabled | 403 | Your account is disabled. Contact your Admin |
| Session expired | 401 | Your session has expired, please sign in again |
| No permission for action | 403 | You don't have permission to do this |
| Record outside scope / missing | 404 | This record doesn't exist or you don't have access |
| Duplicate phone/email | 409 | This contact already exists: LD-xxxxxx … |
| Someone else edited first | 409 | This record was updated by … Reload to see changes |
| Validation failed | 400 | Field-level messages (e.g. "Enter a valid 10-digit phone number") |
| Lost without reason | 400 | Select a lost reason |
| Appointment in the past | 400 | Choose a future date and time |
| BDR double-booked | 409 | {BDR} already has a meeting at this time |
| Import file invalid | 400 | No rows found. Use the template |
| Export too large | 400 | Too many rows (over 50,000). Narrow the date range |
| Server error | 500 | Something went wrong. Please try again; if it continues, contact Admin |
