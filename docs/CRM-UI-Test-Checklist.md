# CRM Portal — UI Test Checklist

Go module by module and tick each item (change `- [ ]` to `- [x]`). If something fails, note the **test ID** (e.g. `L-07`), the role you were logged in as, and what you saw.

**App URL:** http://localhost:3100 (or `npm run dev` → http://localhost:3000)

---

## Before you start — set up test users

Do this once as **Admin** (`admin@crm.local` / `Admin@12345`). Some of these may already exist.

| # | Create | Where |
| --- | --- | --- |
| 1 | A team, e.g. "Sales Team A" | Employee Management → **Teams** tab → **+ Add team** |
| 2 | 1 Manager (in that team) | Employees tab → **+ Add employee**, Role = Manager |
| 3 | 2 BDRs (in that team) | Role = BDR |
| 4 | 1 Telecaller (in that team) | Role = Telecaller |
| 5 | Set the team's Manager | Teams tab → **Edit** → Manager |
| 6 | Add your services | Settings → **Services** list → Save |

**Tip:** use one normal browser window for Admin and **private/incognito windows** (or different browsers) for the other roles, so you can be logged in as several people at once.

---

## Module 1 — Login & Security

- [ ] **A-01** Open the app while logged out → *Expected:* you land on the **Sign in** page.
- [ ] **A-02** Click the 👁 eye icon in the password box → *Expected:* password becomes visible; click again → hidden.
- [ ] **A-03** Sign in with a wrong password → *Expected:* "Invalid email or password".
- [ ] **A-04** Sign in with an unknown email → *Expected:* the **same** message as A-03.
- [ ] **A-05** Enter a wrong password 5 times for one email → *Expected:* "Too many attempts. Try again in 15 minutes" (even with the right password).
- [ ] **A-06** Sign in correctly → *Expected:* Dashboard opens; your name and role show top-right.
- [ ] **A-07** Copy a page URL (e.g. `/leads`), log out, paste it → *Expected:* login page; after signing in you return to that page.
- [ ] **A-08** Top-right menu → **Change password** → wrong current password → *Expected:* "Current password is incorrect".
- [ ] **A-09** Change password with new = "abc" → *Expected:* message about length/letters/numbers.
- [ ] **A-10** Change password correctly → log out → log in with the new one → *Expected:* works.
- [ ] **A-11** Top-right menu → **Log out** → *Expected:* back to Sign in; pressing Back doesn't show data.
- [ ] **A-12** Log in as a **new employee** (first time) → *Expected:* forced to the Change password page before anything else.

---

## Module 2 — Employees & Teams

*Login: Admin*

- [ ] **E-01** Employees tab shows all users with code (EMP-xxxx), email, role badge, team, last login, status.
- [ ] **E-02** Search by name / email / code → list filters as you type.
- [ ] **E-03** Filter by **Role**, **Team**, **Status** → list updates; **Clear filters** resets.
- [ ] **E-04** **+ Add employee** with Role = BDR and **no team** → *Expected:* "Team is required for this role".
- [ ] **E-05** Add employee with an email that already exists → *Expected:* "already exists".
- [ ] **E-06** Add a valid employee → *Expected:* appears in the list with a new EMP code.
- [ ] **E-07** **Edit** an employee (change phone/designation) → *Expected:* saved.
- [ ] **E-08** **Reset password** → *Expected:* a temporary password is shown once; logging in with it forces a password change.
- [ ] **E-09** **Deactivate** a user who owns **no** leads → *Expected:* status becomes Inactive.
- [ ] **E-10** Try logging in as that inactive user → *Expected:* "Your account is disabled".
- [ ] **E-11** **Deactivate** a BDR who **has** leads, without choosing a replacement → *Expected:* message listing their leads/follow-ups/appointments/clients.
- [ ] **E-12** Deactivate again choosing a replacement → *Expected:* done; the replacement now owns those leads and gets a notification.
- [ ] **E-13** **Activate** the user again → *Expected:* they can log in.
- [ ] **E-14** Your own row has no Deactivate button.
- [ ] **E-15** Teams tab → **+ Add team** / **Edit** (name, manager, description) → *Expected:* saved; member count shown.
- [ ] **E-16** *Login: Manager* → Employee Management shows **only their team**, no Add/Edit buttons.
- [ ] **E-17** *Login: BDR or Telecaller* → no "Employee Management" in the menu.

---

## Module 3 — Settings & Audit Log

*Login: Admin*

- [ ] **S-01** Settings shows 4 lists: Lead Sources, Industries, Services, Lost Reasons.
- [ ] **S-02** Add a value (type + Enter or **Add**) → **Save** → "Saved".
- [ ] **S-03** Reorder with ↑ / ↓ and remove with ✕ → Save → the order shows in dropdowns (e.g. Add lead form).
- [ ] **S-04** Remove all values from a list → Save → *Expected:* "Keep at least one value".
- [ ] **S-05** **Audit log** button → list of create / update / login / import / export entries with user and changes.
- [ ] **S-06** Audit log: search by a code like `LD-000001`, filter by action / record type / date.
- [ ] **S-07** *Login: Manager / BDR / Telecaller* → no "Settings" in the menu; typing `/settings` redirects to Dashboard with "You don't have access".

---

## Module 4 — Leads

### List page (`Leads` menu)

- [ ] **L-01** Tabs: All, Open, Unassigned (Admin/Manager), My leads, Follow-up today, Converted, Lost, Deleted (Admin) → each shows the right leads.
- [ ] **L-02** Search by company, contact person, email, lead code, and phone digits → correct results.
- [ ] **L-03** Filters: Status, Assigned to, Source, Industry, Created from/to → list updates; the URL changes (copy-paste the URL in a new tab → same filtered view).
- [ ] **L-04** More than 25 leads → **Next →** / **← Previous** paging works and keeps filters.
- [ ] **L-05** Click the phone number → opens your phone dialer (on mobile).

### Add lead

- [ ] **L-06** **+ Add lead** → Company, Contact person, Contact number, Lead source are marked required (*).
- [ ] **L-07** Save empty form → *Expected:* red messages under required fields.
- [ ] **L-08** Type a phone number that already exists (wait a second) → *Expected:* amber warning "This contact already exists… Open lead".
- [ ] **L-09** Save with a duplicate phone/email → *Expected:* blocked with the duplicate message.
- [ ] **L-10** Phone formats `9876543210`, `09876543210`, `+91 98765 43210` → all saved as the same number (`+919876543210`).
- [ ] **L-11** Save a valid lead → *Expected:* lead page opens with code LD-xxxxxx, status **New**, timeline "Lead created by …".
- [ ] **L-12** *Admin/Manager:* "Assign to" dropdown shows BDRs with their open-lead count; choosing one → lead saved as **Assigned**.

### Lead page

- [ ] **L-13** Details card shows all fields; phone/email/website are clickable.
- [ ] **L-14** **Edit** → change fields → Save → changes shown; timeline shows "Updated …".
- [ ] **L-15** Open the same lead's Edit page in two tabs, save in tab 1, then save in tab 2 → *Expected:* "updated by someone else".
- [ ] **L-16** **Change status** → only allowed statuses are listed (no Converted/Lost/Assigned/Appointment Booked).
- [ ] **L-17** Change status to **Follow-up Required** → date field appears and is required → a follow-up is created.
- [ ] **L-18** Change status to **Proposal Shared** / **Negotiation** → deal value field appears.
- [ ] **L-19** **Log an interaction**: type **Call** → "Call outcome" appears. Save → appears in timeline.
- [ ] **L-20** First call/email on a New or Assigned lead → status changes to **Contacted** automatically.
- [ ] **L-21** Call outcome **Call back later** → Schedule follow-up dialog opens automatically.
- [ ] **L-22** Call outcome **Not interested** or **Wrong number** → Mark lost dialog opens automatically.
- [ ] **L-23** **Mark lost** without reason → error; with reason → status **Lost**, open follow-ups/appointments cancelled, buttons disappear.
- [ ] **L-24** *Admin/Manager:* **Reopen** a Lost lead (choose status + reason) → lead is open again.
- [ ] **L-25** *Admin:* **Delete** → lead disappears from lists; **Deleted** tab → open it → **Restore** brings it back.
- [ ] **L-26** Timeline shows every action with who and when, newest first.

### Role checks

- [ ] **L-27** *Telecaller:* sees only leads **they created**; can edit a lead only while it's unassigned.
- [ ] **L-28** *Telecaller:* Change status list stops at Appointment Booked; no Convert / Mark lost / Assign buttons.
- [ ] **L-29** *BDR:* sees only leads **assigned to them**; no Assign / Import / Delete buttons.
- [ ] **L-30** *BDR:* open another BDR's lead URL directly → *Expected:* "Not found".

---

## Module 5 — Lead Import

*Login: Admin or Manager* — use [samples/lead-import-sample.xlsx](../samples/lead-import-sample.xlsx)

- [ ] **I-01** Leads → **Import** → **Download the template** → an Excel file downloads.
- [ ] **I-02** Choose the sample file → **Preview** → shows Valid / Duplicates / Errors with counts.
- [ ] **I-03** **Import N valid rows** → success message with counts; leads appear in the list as **New**.
- [ ] **I-04** Import the same file again → all rows show under **Duplicates**; nothing imported.
- [ ] **I-05** Edit a row's Lead Source to "XYZ" → Preview → that row is under **Errors** ("Unknown lead source").
- [ ] **I-06** Put a BDR's email in "Assigned Employee Email" → import → those leads are **Assigned**; the BDR gets **one** summary notification.
- [ ] **I-07** Upload a `.pdf` or an empty file → clear error message.
- [ ] **I-08** **Import history** card lists past imports with counts.
- [ ] **I-09** *BDR / Telecaller:* no Import button.

---

## Module 6 — Lead Assignment

*Login: Admin or Manager*

- [ ] **AS-01** Allocation table shows each BDR with counts per status, Total open, Converted (month).
- [ ] **AS-02** Click a number → Leads list filtered to that BDR + status.
- [ ] **AS-03** Unassigned queue lists New, unassigned leads.
- [ ] **AS-04** Tick 1 lead + choose 1 BDR → **Assign** → "Assigned 1 lead(s)"; lead leaves the queue.
- [ ] **AS-05** Tick several leads + choose 2 BDRs → button says **Distribute equally** → leads are shared between them.
- [ ] **AS-06** Select-all checkbox works.
- [ ] **AS-07** Lead page → **Reassign** without reason → error; with reason → new owner shown; Assignment history updated.
- [ ] **AS-08** After reassign, the old and new BDR both get a notification; pending follow-ups/appointments moved (if the box was ticked).
- [ ] **AS-09** *Manager:* can only pick BDRs from **their own team**.
- [ ] **AS-10** *BDR / Telecaller:* no "Lead Assignment" menu.

---

## Module 7 — Follow-ups

- [ ] **F-01** Lead page → Follow-ups → **+ Schedule** → date/time, type, notes → saved; shows on the lead and in timeline.
- [ ] **F-02** Pick a time in the past → *Expected:* "Choose a future date and time".
- [ ] **F-03** Follow-ups menu → tabs **Today / Overdue / Upcoming / Completed / All** with counts on Today and Overdue.
- [ ] **F-04** **+ Schedule follow-up** from the Follow-ups page → search and pick a lead → saved.
- [ ] **F-05** **Complete** → enter outcome → moves to Completed tab; timeline shows the outcome.
- [ ] **F-06** **Reschedule** → new time + reason → time updated; timeline shows old → new.
- [ ] **F-07** **Cancel** → reason required → status Cancelled.
- [ ] **F-08** Overdue follow-ups show the due time in **red**.
- [ ] **F-09** Leads list "Next follow-up" column matches the earliest pending follow-up.
- [ ] **F-10** *Admin/Manager:* filter by Employee and Type; on **All** tab also by Status and date.
- [ ] **F-11** *Reminder (wait up to 5 min):* schedule a follow-up **20 minutes** from now → the 🔔 shows "Follow-up at …".
- [ ] **F-12** *Reminder:* a follow-up more than 1 hour overdue becomes **Missed**; completing it later shows a **Late** badge.

---

## Module 8 — Appointments & Calendar

### Booking

- [ ] **AP-01** **+ Book appointment** → search lead, date/time, **Duration** dropdown, BDR, Mode.
- [ ] **AP-02** Mode **Online** → Meeting link required; **Offline** → Location required.
- [ ] **AP-03** Book → appears on the calendar; lead status becomes **Appointment Booked**; BDR gets a notification.
- [ ] **AP-04** Book the same BDR at an overlapping time (e.g. 11:00 for 60 min, then 11:30) → *Expected:* "already has a meeting at…".
- [ ] **AP-05** Book right after a meeting ends (12:00 in the example) → allowed.
- [ ] **AP-06** Booking from a lead with no owner → the lead becomes assigned to that BDR.
- [ ] **AP-07** Lead page → Appointments → **+ Book** → BDR is pre-selected.

### Calendar views

- [ ] **AP-08** Tabs **Day / Week / Month / List / Needs outcome**; Week is the default.
- [ ] **AP-09** **←**, **Today**, **→** move through days / weeks / months; the title shows the period.
- [ ] **AP-10** **Week:** today's column is highlighted; empty days show "Free"; the **+** on a day opens booking with that date filled in.
- [ ] **AP-11** **Day:** hourly rows 8 AM–8 PM; click **+ Book 15:00** → booking opens with that date and time.
- [ ] **AP-12** **Month:** full grid; more than 3 meetings on a day shows "+N more" → opens that day.
- [ ] **AP-13** Click a date number (week/month) → opens the Day view for that date.
- [ ] **AP-14** Meeting colours match the legend; online 💻 / offline 📍 icons show.
- [ ] **AP-15** Counts line (Upcoming, Completed, No show, Cancelled) matches what's on screen.
- [ ] **AP-16** Filters: search, Status, Mode, BDR (Admin/Manager) or "Only mine" (BDR).

### Detail panel

- [ ] **AP-17** Click a meeting → side panel with time, duration, mode, link/location, phone, BDR, booked by, remarks.
- [ ] **AP-18** **Join meeting** opens the link; offline location opens Google Maps.
- [ ] **AP-19** **Add to calendar** downloads an `.ics` file that opens in Outlook/Google/Apple Calendar with a 15-minute alert.
- [ ] **AP-20** **Open lead** goes to the lead page. **✕** closes the panel.

### Actions

- [ ] **AP-21** **Confirm** → status Confirmed (green).
- [ ] **AP-22** **Reschedule** → new time + reason → moved; BDR and booker notified; history shown in the panel.
- [ ] **AP-23** Reschedule the same meeting 3 times → "Rescheduled 3×" badge.
- [ ] **AP-24** **Cancel** → reason → Cancelled (struck through); lead goes back to its previous status.
- [ ] **AP-25** **Complete** → remarks + next step:
  - [ ] Proposal / Negotiation → lead status changes
  - [ ] Needs a follow-up → lead page opens with the follow-up dialog
  - [ ] Agreed → lead page opens with the Convert dialog
  - [ ] Not interested → lead page opens with Mark lost dialog
- [ ] **AP-26** **No show** → status No Show → lead page opens with the follow-up dialog.
- [ ] **AP-27** A meeting whose time has passed (still Scheduled/Confirmed) shows the amber **Outcome?** tag, the header says "N meetings waiting for an outcome", and it's listed under **Needs outcome**.

### Role checks

- [ ] **AP-28** *Telecaller:* sees appointments they booked; can Confirm/Reschedule/Cancel but **not** Complete/No show.
- [ ] **AP-29** *BDR:* sees only their meetings; can record outcomes only for their own.
- [ ] **AP-30** *Reminder (wait up to 5 min):* a meeting starting within 60 minutes → 🔔 "Meeting at …".

---

## Module 9 — Clients

- [ ] **C-01** Lead page → **Convert** → form pre-filled from the lead; Services and Agreement start date required.
- [ ] **C-02** Convert → client page opens (CL-xxxxxx); lead status **Converted** with "Open client" button; open follow-ups/appointments cancelled.
- [ ] **C-03** Manager and account manager get a "Converted" notification.
- [ ] **C-04** Clients list: search, filter by Status / Service / Industry / Account manager.
- [ ] **C-05** Client page: Details, **Origin** card (original lead, source, sourced by, converted by, days to convert).
- [ ] **C-06** "Full history" shows the lead's timeline from before conversion too.
- [ ] **C-07** **Edit** client → saved; timeline shows the change.
- [ ] **C-08** **Change status** to On Hold without reason → error; with reason → saved.
- [ ] **C-09** *Admin/Manager:* change Account manager → both old and new are notified.
- [ ] **C-10** *BDR:* sees only clients where they're the account manager; can't change account manager.
- [ ] **C-11** *Telecaller:* no "Clients" menu.
- [ ] **C-12** *Admin:* **Reopen** a converted lead → option to set the client Inactive.

---

## Module 10 — Dashboard

- [ ] **D-01** 8 cards: Total, New, Assigned, Contacted, Appointments Booked, Follow-ups Pending, Converted, Lost.
- [ ] **D-02** Click each card → opens the matching filtered list.
- [ ] **D-03** Change From/To dates → numbers update.
- [ ] **D-04** **Today's appointments** lists today's meetings with Join link.
- [ ] **D-05** **Upcoming follow-ups** (next 7 days) with red overdue count.
- [ ] **D-06** **Monthly lead conversion** chart (12 months) and **Pipeline by status** chart show bars.
- [ ] **D-07** **Recent activity** shows latest actions with links to leads.
- [ ] **D-08** *Admin/Manager:* **Employee performance** table + "Full report" link.
- [ ] **D-09** Numbers differ by role: Admin = whole company, Manager = team, BDR / Telecaller = their own.

---

## Module 11 — Notifications

- [ ] **N-01** 🔔 shows a red unread count.
- [ ] **N-02** Click 🔔 → list of notifications, unread in bold.
- [ ] **N-03** Click a notification → it opens the related lead / appointment and becomes read.
- [ ] **N-04** **Mark all as read** → count disappears.
- [ ] **N-05** New notifications appear within ~1 minute without refreshing the page.
- [ ] **N-06** Check these trigger a notification for the right person:
  - [ ] Lead assigned → BDR
  - [ ] Lead reassigned → old + new BDR
  - [ ] Appointment booked → BDR
  - [ ] Appointment rescheduled / cancelled → BDR + booker
  - [ ] Lead converted → Manager + account manager

---

## Module 12 — Reports

*Login: Admin or Manager*

- [ ] **R-01** 11 reports in the left menu; clicking each shows summary numbers, a chart and a table.
  - [ ] Total Leads Generated
  - [ ] Leads Assigned Employee-wise
  - [ ] Leads Contacted
  - [ ] Appointments Booked
  - [ ] Appointments Completed
  - [ ] Lead Conversion Rate
  - [ ] Lost Leads
  - [ ] Pending Follow-ups
  - [ ] Employee Performance
  - [ ] Weekly Sales
  - [ ] Monthly Sales
- [ ] **R-02** Filters From / To, Team (Admin), Employee, Lead source change the results.
- [ ] **R-03** **Export Excel** → `.xlsx` downloads with title, period and the same rows.
- [ ] **R-04** **Export CSV** → `.csv` opens correctly in Excel.
- [ ] **R-05** Each export appears in the Audit log as "Export".
- [ ] **R-06** *Manager:* only team members appear; picking someone outside the team isn't possible.
- [ ] **R-07** *BDR / Telecaller:* no "Reports" menu; `/reports` redirects to Dashboard.

---

## Module 13 — General / layout

- [ ] **G-01** Left menu shows only the items allowed for the role:

  | Menu | Admin | Manager | BDR | Telecaller |
  | --- | --- | --- | --- | --- |
  | Dashboard, Leads, Follow-ups, Appointments | ✓ | ✓ | ✓ | ✓ |
  | Lead Assignment, Reports | ✓ | ✓ | — | — |
  | Clients | ✓ | ✓ | ✓ | — |
  | Employee Management | ✓ | ✓ (view) | — | — |
  | Settings | ✓ | — | — | — |

- [ ] **G-02** On a phone (or narrow browser window): ☰ opens the menu; tables turn into stacked cards; no sideways scrolling.
- [ ] **G-03** Dialogs close with ✕, **Cancel**, the Esc key, or clicking outside.
- [ ] **G-04** Opening a wrong URL (e.g. `/leads/123`) shows a friendly "Not found" page.
- [ ] **G-05** All dates/times show in Indian time (IST).

---

## Reporting a problem

Copy this for each issue:

```
Test ID:
Logged in as (role):
Page / URL:
What I did:
What I expected:
What happened (screenshot if possible):
```
