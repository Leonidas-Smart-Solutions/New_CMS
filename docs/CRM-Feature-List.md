# CRM Portal — Feature List

**Version:** 1.0 · **Date:** 2026-11-27
**Related docs:** [Technical Design](CRM-Technical-Design.md) · [Application Flows](CRM-Application-Flows.md)

A high-level list of everything the CRM will do. **116 features across 14 areas**. All of them are in scope for the first release, delivered over 7 build phases.

**Legend**
- **Phase** — the build phase it is delivered in (see [Delivery Plan](CRM-Technical-Design.md#9-delivery-plan))
- **Roles** — A = Admin · M = Manager · B = BDR · T = Telecaller
- **Source** — **Req** = in the requirement document · **Added** = added to fill a gap or improve usability

---

## At a glance

| # | Area | Features | Phase | Main users |
| --- | --- | --- | --- | --- |
| 1 | Login & Security | 8 | 1 | All |
| 2 | Employee & Team Management | 9 | 3 | A, M |
| 3 | Dashboard | 10 | 6 | All |
| 4 | Lead Management | 16 | 2 | All |
| 5 | Lead Import | 6 | 2 | A, M |
| 6 | Lead Assignment | 8 | 3 | A, M |
| 7 | Follow-up Management | 9 | 4 | All |
| 8 | Appointment Management | 11 | 4 | All |
| 9 | Client Management | 8 | 5 | A, M, B |
| 10 | Activity Tracking | 6 | 2 | All |
| 11 | Notifications & Reminders | 9 | 6 | All |
| 12 | Reports & Analytics | 8 | 6 | A, M |
| 13 | Settings & Administration | 5 | 7 | A |
| 14 | Platform & Non-functional | 3 + standards | 1–7 | — |

---

## 1. Login & Security

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-1.1 | Secure email + password login | All | Req |
| F-1.2 | Four user roles: Admin, Manager, BDR, Telecaller | All | Req |
| F-1.3 | Role-based access — each role sees only its own menus, actions and data | All | Req |
| F-1.4 | Data scoping — Manager sees team, BDR sees assigned leads, Telecaller sees own leads | All | Added |
| F-1.5 | Change own password | All | Added |
| F-1.6 | Admin password reset with forced change on next login | A | Added |
| F-1.7 | Auto logout after 8 hours; blocked login for disabled accounts | All | Added |
| F-1.8 | Protection against repeated wrong-password attempts | All | Added |

## 2. Employee & Team Management

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-2.1 | Add, edit and view employees with auto employee code | A | Req |
| F-2.2 | Assign a role and team to each employee | A | Req |
| F-2.3 | Activate / deactivate employees (never deleted) | A | Added |
| F-2.4 | Hand over leads, follow-ups, appointments and clients when deactivating | A | Added |
| F-2.5 | Create teams with one Manager each | A | Added |
| F-2.6 | Add / remove team members | A | Added |
| F-2.7 | Managers view their team members | M | Added |
| F-2.8 | Open-lead count per employee shown when assigning | A, M | Added |
| F-2.9 | Search and filter employees by role, team, status | A, M | Added |

## 3. Dashboard

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-3.1 | 8 metric cards: Total, New, Assigned, Contacted, Appointments Booked, Follow-ups Pending, Converted, Lost | All | Req |
| F-3.2 | Today's scheduled appointments | All | Req |
| F-3.3 | Upcoming follow-ups with overdue count | All | Req |
| F-3.4 | Recent lead activities feed | All | Req |
| F-3.5 | Employee-wise performance table | A, M | Req |
| F-3.6 | Monthly lead conversion chart (12 months) | All | Req |
| F-3.7 | Lead status funnel | All | Added |
| F-3.8 | Date range selector (today, week, month, custom) | All | Added |
| F-3.9 | Click any card to open the matching filtered list | All | Added |
| F-3.10 | Role-specific view — company, team or personal numbers | All | Added |

## 4. Lead Management

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-4.1 | Add new leads manually with all 14 lead fields | All | Req |
| F-4.2 | Auto-generated Lead ID (LD-000123) | All | Req |
| F-4.3 | Edit lead details | All (scoped) | Req |
| F-4.4 | Lead detail page with all info, timeline, follow-ups, appointments | All | Req |
| F-4.5 | 10 lead statuses from New to Converted / Lost | All | Req |
| F-4.6 | Change lead status with required details per status | All (scoped) | Req |
| F-4.7 | Duplicate prevention by phone number and email | All | Req |
| F-4.8 | Search by company name, contact name, phone or email | All | Req |
| F-4.9 | Filter by status, employee, source, industry, date range | All | Req |
| F-4.10 | Quick tabs: Unassigned, My leads, Due today, Converted, Lost | All | Added |
| F-4.11 | Mark lead as Lost with a mandatory reason | A, M, B | Req |
| F-4.12 | Deal value on leads for sales reporting | A, M, B | Added |
| F-4.13 | Reopen Lost / Converted leads (with reason) | A, M | Added |
| F-4.14 | Soft delete and restore leads | A | Added |
| F-4.15 | Warning when two people edit the same lead at once | All | Added |
| F-4.16 | Shareable filtered views (filters saved in the link) | All | Added |

## 5. Lead Import

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-5.1 | Import leads from Excel (.xlsx/.xls) and CSV | A, M | Req |
| F-5.2 | Downloadable import template | A, M | Added |
| F-5.3 | Column mapping for files with different headers | A, M | Added |
| F-5.4 | Preview of valid rows, duplicates and errors before importing | A, M | Added |
| F-5.5 | Optional assignment during import (assignee column) | A, M | Added |
| F-5.6 | Import result summary, error report download and import history | A, M | Added |

## 6. Lead Assignment

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-6.1 | Assign leads to employees manually | A, M | Req |
| F-6.2 | Reassign leads between employees (with reason) | A, M | Req |
| F-6.3 | Bulk assign many leads at once | A, M | Added |
| F-6.4 | Distribute leads equally across selected employees | A, M | Added |
| F-6.5 | Employee-wise lead allocation view by status | A, M | Req |
| F-6.6 | Unassigned leads queue | A, M | Added |
| F-6.7 | Assignment dates and full assignment history per lead | A, M | Req |
| F-6.8 | Notify employees on new or changed assignments | B, T | Req |

## 7. Follow-up Management

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-7.1 | Schedule follow-ups with date, time, type (Call/Email/Meeting) and notes | All | Req |
| F-7.2 | Today's follow-up list | All | Req |
| F-7.3 | Overdue follow-up list | All | Req |
| F-7.4 | Upcoming and completed follow-up lists | All | Added |
| F-7.5 | Mark follow-up complete with outcome | All | Req |
| F-7.6 | Reschedule or cancel follow-ups | All | Added |
| F-7.7 | Follow-up history per lead | All | Req |
| F-7.8 | Reminders before due time and when overdue | All | Req |
| F-7.9 | Auto-mark missed follow-ups; prompt to schedule next one after completion | All | Added |

## 8. Appointment Management

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-8.1 | Book appointments with all 10 required fields | All | Req |
| F-8.2 | Auto Appointment ID (AP-000045) | All | Req |
| F-8.3 | Online (meeting link) or Offline (location) mode | All | Req |
| F-8.4 | 6 appointment statuses: Scheduled, Confirmed, Completed, Rescheduled, Cancelled, No Show | All | Req |
| F-8.5 | Telecaller books, BDR handles | T, B | Req |
| F-8.6 | BDR double-booking check | All | Added |
| F-8.7 | Reschedule with reason and full reschedule history | All | Req |
| F-8.8 | Record meeting outcome and next step (proposal, follow-up, convert, lost) | B | Req |
| F-8.9 | No-show handling with follow-up prompt | B | Added |
| F-8.10 | Calendar view (day / week / month) and list view | All | Added |
| F-8.11 | Lead status updated automatically when an appointment is booked | All | Added |

## 9. Client Management

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-9.1 | Convert lead to client in one step (pre-filled form) | A, M, B | Req |
| F-9.2 | Auto Client ID (CL-000012) with all 12 client fields | A, M, B | Req |
| F-9.3 | 4 client statuses: Active, Inactive, On Hold, Completed | A, M, B | Req |
| F-9.4 | Client list with search and filters | A, M, B | Added |
| F-9.5 | Client detail page with full history from first lead contact | A, M, B | Req |
| F-9.6 | Services provided, agreement start date, contract value | A, M, B | Req |
| F-9.7 | Account manager assignment and change | A, M | Req |
| F-9.8 | Lead-to-client origin: who sourced, who converted, days to convert | A, M | Added |

## 10. Activity Tracking

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-10.1 | Complete interaction timeline for every lead and client | All | Req |
| F-10.2 | Activity types: calls, emails, meetings, appointments, notes, status changes, follow-ups, assignments | All | Req |
| F-10.3 | Every entry records employee, date, time and description | All | Req |
| F-10.4 | Quick log box for calls (with outcome), emails, meetings, notes | All | Added |
| F-10.5 | Automatic entries for status, assignment, follow-up and appointment changes | All | Added |
| F-10.6 | Filter timeline by activity type | All | Added |

## 11. Notifications & Reminders

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-11.1 | In-app notification bell with unread count | All | Req |
| F-11.2 | New lead assignment alerts | B, T | Req |
| F-11.3 | Lead reassignment alerts (old and new owner) | B, T | Req |
| F-11.4 | Upcoming appointment reminders (60 and 15 min before) | B, T | Req |
| F-11.5 | Rescheduled appointment alerts | B, T | Req |
| F-11.6 | Pending follow-up reminders | All | Req |
| F-11.7 | Overdue follow-up alerts + daily manager digest | All | Req |
| F-11.8 | "Record meeting outcome" reminder after appointments | B | Added |
| F-11.9 | Conversion alerts to Manager | M | Added |

## 12. Reports & Analytics

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-12.1 | 10 reports: Leads Generated, Leads by Employee, Leads Contacted, Appointments Booked, Appointments Completed, Conversion Rate, Lost Leads, Pending Follow-ups, Employee Performance, Weekly/Monthly Sales | A, M | Req |
| F-12.2 | Date range filter on every report | A, M | Req |
| F-12.3 | Team, employee and lead source filters | A, M | Added |
| F-12.4 | Charts with each report | A, M | Added |
| F-12.5 | Export reports to Excel and CSV | A, M | Req |
| F-12.6 | Export lead, follow-up, appointment and client lists | A, M | Added |
| F-12.7 | Lost reasons analysis and appointment show rate | A, M | Added |
| F-12.8 | Managers see team data only | M | Added |

## 13. Settings & Administration

| ID | Feature | Roles | Source |
| --- | --- | --- | --- |
| F-13.1 | Manage dropdown lists: lead sources, industries, services, lost reasons | A | Added |
| F-13.2 | Company profile (name, logo, timezone) | A | Added |
| F-13.3 | Reminder timing rules | A | Added |
| F-13.4 | Audit log viewer (who changed what, when) | A | Req |
| F-13.5 | First-time setup with default data | A | Added |

## 14. Platform & Non-functional

| ID | Feature | Source |
| --- | --- | --- |
| F-14.1 | Responsive web interface (desktop, tablet, phone) | Req |
| F-14.2 | Database backup and restore | Req |
| F-14.3 | Deployment guide | Added |

**Quality standards** (apply across all features)

| Standard | Target | Source |
| --- | --- | --- |
| Speed | Pages load in under 2 seconds; lists paginated | Req |
| Concurrent use | Many employees working at once without conflicts | Req |
| Data security | Encrypted passwords, secure cookies, encrypted DB connection | Req |
| Logging | Activity and modification logs on every change | Req |
| Easy navigation | 9-item main menu as specified in the requirement doc | Req |
| Free tools | Next.js, MongoDB, and open-source libraries only | Added |

---

## Feature count by source

| Source | Count |
| --- | --- |
| From the requirement document (Req) | 62 |
| Added to fill gaps / improve usability (Added) | 54 |
| **Total** | **116** |

---

## Not in this release (future ideas)

| Idea | Why later |
| --- | --- |
| Email / WhatsApp / SMS notifications | Requirement doc says in-app first |
| Click-to-call and call recording (telephony integration) | Needs a paid provider |
| Google / Outlook calendar sync for appointments | Nice-to-have once appointments are stable |
| Send emails from inside the CRM | Needs an email service setup |
| Mobile app | Responsive web covers phones for now |
| Automatic lead assignment rules (by source, region) | Manual and bulk assignment cover current needs |
| Quotes / invoices / payments for clients | Outside the CRM scope in the requirement doc |
| Custom fields per company | Fixed fields cover the requirement doc |
| Two-factor login | Can be added on top of current login |
