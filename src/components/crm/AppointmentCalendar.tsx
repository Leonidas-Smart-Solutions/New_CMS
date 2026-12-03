import Link from "next/link";
import type { SessionUser } from "@/lib/auth";
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, LEAD_STATUSES, type Tone } from "@/lib/constants";
import { addDays, formatDate, formatDateTime, formatTime, hourOf, toDateInput, APP_TIMEZONE } from "@/lib/dates";
import { needsOutcome, type AppointmentDetail, type AppointmentRow } from "@/services/appointment.service";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { Card, DetailList } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { AppointmentActions } from "./RowActions";
import { DayOverflow } from "./DayOverflow";

/**
 * Calendar building blocks for the Appointments page (all server-rendered).
 * Links are built by the page and passed in, so these stay simple and reusable.
 */

const CHIP: Record<Tone, string> = {
  blue: "border-blue-500 bg-blue-50 text-blue-900",
  green: "border-emerald-500 bg-emerald-50 text-emerald-900",
  gray: "border-slate-400 bg-slate-50 text-slate-700",
  amber: "border-amber-500 bg-amber-50 text-amber-900",
  red: "border-red-500 bg-red-50 text-red-900",
  purple: "border-purple-500 bg-purple-50 text-purple-900",
  indigo: "border-indigo-500 bg-indigo-50 text-indigo-900",
  teal: "border-teal-500 bg-teal-50 text-teal-900",
};
const DOT: Record<Tone, string> = {
  blue: "bg-blue-500", green: "bg-emerald-500", gray: "bg-slate-400", amber: "bg-amber-500",
  red: "bg-red-500", purple: "bg-purple-500", indigo: "bg-indigo-500", teal: "bg-teal-500",
};

export type CalendarLinks = {
  /** Opens the detail panel for an appointment. */
  focus: (id: string) => string;
  /** Opens the booking dialog pre-filled with a day (and optional "HH:MM"). */
  book: (day: string, time?: string) => string;
  /** Switches to the day view for a date. */
  day: (day: string) => string;
};

const weekdayLabel = (d: Date, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, ...opts }).format(d);

export function Chip({ a, href, focused, compact = false }: { a: AppointmentRow; href: string; focused?: boolean; compact?: boolean }) {
  const late = needsOutcome(a);
  const ended = ["cancelled", "no_show"].includes(a.status);
  return (
    <Link
      href={href}
      scroll={false}
      title={`${formatTime(a.scheduledAt)} ${a.companyName} — ${APPOINTMENT_STATUSES.label(a.status)}`}
      className={`block rounded-md border-l-4 px-2 py-1 text-xs leading-snug transition hover:shadow ${CHIP[APPOINTMENT_STATUSES.tone(a.status)]} ${ended ? "opacity-60" : ""} ${focused ? "ring-2 ring-brand-500" : ""}`}
    >
      <span className="flex items-center gap-1">
        <span className="font-semibold">{formatTime(a.scheduledAt)}</span>
        <span aria-label={a.mode === "online" ? "Online" : "Offline"} className="opacity-70"><Icon name={a.mode === "online" ? "video" : "pin"} className="h-3 w-3" /></span>
        {late && <span className="ml-auto rounded bg-amber-500 px-1 text-[10px] font-semibold text-snow">Outcome?</span>}
      </span>
      <span className={`block truncate ${a.status === "cancelled" ? "line-through" : ""}`}>{a.companyName}</span>
      {!compact && <span className="block truncate text-[11px] opacity-75">{a.assignedBdr?.name}</span>}
    </Link>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      {APPOINTMENT_STATUSES.list.map((s) => (
        <span key={s.value} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${DOT[s.tone]}`} />
          {s.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="rounded bg-amber-500 px-1 text-[10px] font-semibold text-snow">Outcome?</span> meeting over, no outcome recorded
      </span>
    </div>
  );
}

const byDay = (items: AppointmentRow[], day: Date) => items.filter((a) => toDateInput(a.scheduledAt) === toDateInput(day));

/** Week/month cells show this many meetings; the rest sit behind "+N more" so cells keep their size. */
const VISIBLE_PER_DAY = 2;

function DayChips({ day, list, links, focusId, compact = false }: { day: Date; list: AppointmentRow[]; links: CalendarLinks; focusId?: string; compact?: boolean }) {
  const key = toDateInput(day);
  const chips = (rows: AppointmentRow[], small: boolean) =>
    rows.map((a) => <Chip key={a._id} a={a} href={links.focus(a._id)} focused={a._id === focusId} compact={small} />);
  return (
    <div className="space-y-1">
      {chips(list.slice(0, VISIBLE_PER_DAY), compact)}
      {list.length > VISIBLE_PER_DAY && (
        <DayOverflow
          hidden={list.length - VISIBLE_PER_DAY}
          title={`${weekdayLabel(day, { weekday: "long", day: "numeric", month: "long" })} · ${list.length} meetings`}
          dayHref={links.day(key)}
          bookHref={links.book(key)}
        >
          {chips(list, false)}
        </DayOverflow>
      )}
    </div>
  );
}

/** One day split into hourly rows; click an empty hour to book that slot. */
export function DayView({ day, items, links, focusId }: { day: Date; items: AppointmentRow[]; links: CalendarLinks; focusId?: string }) {
  const hours = items.map((a) => hourOf(a.scheduledAt));
  const first = Math.min(8, ...hours);
  const last = Math.max(20, ...hours);
  const key = toDateInput(day);
  const nowHour = key === toDateInput() ? hourOf(new Date()) : -1;
  return (
    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((h) => {
        const slot = items.filter((a) => hourOf(a.scheduledAt) === h);
        const time = `${String(h).padStart(2, "0")}:00`;
        return (
          <div key={h} className={`flex min-h-14 gap-3 px-3 py-2 ${h === nowHour ? "bg-brand-50/50" : ""}`}>
            <span className="w-14 shrink-0 pt-1 text-xs font-medium text-slate-500">{h % 12 || 12} {h < 12 ? "AM" : "PM"}</span>
            <div className="grid flex-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {slot.map((a) => <Chip key={a._id} a={a} href={links.focus(a._id)} focused={a._id === focusId} />)}
              <Link href={links.book(key, time)} scroll={false} className="flex items-center rounded-md border border-dashed border-transparent px-2 text-xs text-slate-400 hover:border-slate-300 hover:text-brand-600">
                + Book {time}
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function WeekView({ start, items, links, focusId }: { start: Date; items: AppointmentRow[]; links: CalendarLinks; focusId?: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const today = toDateInput();
  return (
    <div className="grid gap-2 md:grid-cols-7">
      {days.map((day) => {
        const key = toDateInput(day);
        const list = byDay(items, day);
        return (
          <div key={key} className={`flex min-h-36 flex-col rounded-lg border p-2 ${key === today ? "border-brand-500 bg-brand-50/40" : "border-slate-200"}`}>
            <div className="mb-1.5 flex items-center justify-between">
              <Link href={links.day(key)} className={`text-xs font-semibold hover:underline ${key === today ? "text-brand-700" : "text-slate-600"}`}>
                {weekdayLabel(day, { weekday: "short", day: "numeric", month: "short" })}
              </Link>
              <Link href={links.book(key)} scroll={false} className="rounded px-1.5 text-sm leading-none text-slate-400 hover:bg-white hover:text-brand-600" aria-label={`Book on ${key}`} title="Book an appointment">+</Link>
            </div>
            {list.length ? <DayChips day={day} list={list} links={links} focusId={focusId} /> : <p className="pt-2 text-center text-[11px] text-slate-300">Free</p>}
          </div>
        );
      })}
    </div>
  );
}

export function MonthView({ month, gridStart, items, links, focusId }: { month: string; gridStart: Date; items: AppointmentRow[]; links: CalendarLinks; focusId?: string }) {
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const today = toDateInput();
  return (
    <div>
      <div className="hidden grid-cols-7 gap-px pb-1 text-center text-xs font-semibold text-slate-500 md:grid">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 md:grid-cols-7">
        {days.map((day) => {
          const key = toDateInput(day);
          const inMonth = key.slice(0, 7) === month;
          const list = byDay(items, day);
          if (!inMonth && !list.length) return <div key={key} className="hidden min-h-24 bg-slate-50 md:block" />;
          return (
            <div key={key} className={`min-h-24 p-1.5 ${inMonth ? "bg-white" : "bg-slate-50"} ${key === today ? "ring-2 ring-inset ring-brand-500" : ""}`}>
              <div className="mb-1 flex items-center justify-between">
                <Link href={links.day(key)} className={`text-xs font-semibold hover:underline ${inMonth ? "text-slate-700" : "text-slate-400"}`}>
                  <span className="md:hidden">{weekdayLabel(day, { weekday: "short" })} </span>
                  {Number(key.slice(8))}
                </Link>
                <Link href={links.book(key)} scroll={false} className="rounded px-1 text-sm leading-none text-slate-300 hover:text-brand-600" aria-label={`Book on ${key}`}>+</Link>
              </div>
              <DayChips day={day} list={list} links={links} focusId={focusId} compact />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Everything about one appointment, with its actions (right-hand panel). */
export function AppointmentPanel({ a, user, closeHref }: { a: AppointmentDetail; user: SessionUser; closeHref: string }) {
  const late = needsOutcome(a);
  return (
    <Card
      title={<span className="flex items-center gap-2">{a.appointmentCode} <OptionBadge of={APPOINTMENT_STATUSES} value={a.status} /></span>}
      actions={<Link href={closeHref} scroll={false} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close"><Icon name="close" /></Link>}
      className="lg:sticky lg:top-20"
    >
      <div className="space-y-4">
        <div>
          <Link href={`/leads/${a.lead?._id}`} className="text-base font-semibold text-slate-900 hover:underline">{a.companyName}</Link>
          <p className="text-sm text-slate-500">{a.contactPerson}{a.lead && <> · <OptionBadge of={LEAD_STATUSES} value={a.lead.status} /></>}</p>
        </div>
        {late && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">This meeting is over. Record the outcome below.</p>}
        <DetailList
          items={[
            { label: "When", value: `${formatDateTime(a.scheduledAt)} · ${a.durationMins ?? 30} min` },
            { label: "Mode", value: APPOINTMENT_MODES.label(a.mode) },
            {
              label: a.mode === "online" ? "Meeting link" : "Location",
              value: a.mode === "online"
                ? a.meetingLink && <a className="link break-all" href={a.meetingLink} target="_blank" rel="noreferrer">{a.meetingLink}</a>
                : a.location && <a className="link" href={`https://maps.google.com/?q=${encodeURIComponent(a.location)}`} target="_blank" rel="noreferrer">{a.location}</a>,
            },
            { label: "Phone", value: a.lead?.phone && <a className="link" href={`tel:+${a.lead.phone}`}>+{a.lead.phone}</a> },
            { label: "BDR", value: a.assignedBdr?.name },
            { label: "Booked by", value: `${a.bookedBy?.name ?? "—"} on ${formatDate(a.createdAt)}` },
            { label: "Remarks", value: a.remarks },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {a.mode === "online" && a.meetingLink && <a href={a.meetingLink} target="_blank" rel="noreferrer" className={buttonClass({ size: "sm" })}>Join meeting</a>}
          <a href={`/api/appointments/${a._id}/ics`} className={buttonClass({ size: "sm", variant: "secondary" })}>Add to calendar</a>
          <Link href={`/leads/${a.lead?._id}`} className={buttonClass({ size: "sm", variant: "secondary" })}>Open lead</Link>
        </div>
        <AppointmentActions appointment={a} user={user} />
        {a.rescheduleHistory.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Reschedule history {a.rescheduleHistory.length >= 3 && <Badge tone="amber">{a.rescheduleHistory.length}×</Badge>}
            </p>
            <ul className="space-y-1 text-xs text-slate-600">
              {a.rescheduleHistory.map((h, i) => (
                <li key={i}>{formatDateTime(h.from)} → {formatDateTime(h.to)}{h.reason ? ` · ${h.reason}` : ""}{h.by?.name ? ` (${h.by.name})` : ""}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}
