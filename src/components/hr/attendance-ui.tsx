import Link from "next/link";
import { ATTENDANCE_STATUSES, type Tone } from "@/lib/constants";
import { formatMinutes, formatMonthKey, formatTime, shiftMonth, monthKey, toDateInput, weekdayOf } from "@/lib/dates";
import { withParams, type SearchParams } from "@/lib/query";
import type { AttendanceRecord, DayKind, MonthSummary } from "@/services/attendance.service";
import { dayKindLabel } from "@/services/attendance.service";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";

/** Tone for any day kind: recorded statuses use their own colour; derived kinds are neutral. */
export const dayKindTone = (kind: DayKind): Tone =>
  kind === "weekly_off" ? "indigo" : kind === "unmarked" || kind === "upcoming" ? "gray" : ATTENDANCE_STATUSES.tone(kind);

export function DayBadge({ kind, late }: { kind: DayKind; late?: boolean | null }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={dayKindTone(kind)} dot>{dayKindLabel(kind)}</Badge>
      {late && <Badge tone="red">Late</Badge>}
    </span>
  );
}

/** "‹ November 2026 ›" — changes ?month= and keeps the other query params. */
export function MonthNav({ month, params, basePath }: { month: string; params: SearchParams; basePath: string }) {
  const next = shiftMonth(month, 1);
  const link = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";
  return (
    <div className="flex items-center gap-2">
      <Link className={link} href={withParams(basePath, params, { month: shiftMonth(month, -1) })} aria-label="Previous month"><Icon name="prev" /></Link>
      <span className="min-w-36 text-center text-sm font-semibold text-slate-800">{formatMonthKey(month)}</span>
      {next <= monthKey() ? (
        <Link className={link} href={withParams(basePath, params, { month: next })} aria-label="Next month"><Icon name="next" /></Link>
      ) : (
        <span className={`${link} text-slate-300`} aria-hidden><Icon name="next" /></span>
      )}
    </div>
  );
}

const CELL_TONES: Record<Tone, string> = {
  gray: "bg-slate-50 border-slate-200 text-slate-500",
  blue: "bg-blue-50 border-blue-200 text-blue-800",
  green: "bg-emerald-50 border-emerald-200 text-emerald-800",
  amber: "bg-amber-50 border-amber-200 text-amber-800",
  red: "bg-rose-50 border-rose-200 text-rose-800",
  purple: "bg-purple-50 border-purple-200 text-purple-800",
  indigo: "bg-indigo-50/60 border-indigo-100 text-indigo-700",
  teal: "bg-teal-50 border-teal-200 text-teal-800",
};

/** Month grid (Mon → Sun) with each day's status, times and remarks. */
export function AttendanceCalendar({ days }: { days: { day: string; kind: DayKind; record: AttendanceRecord | null; holidayName?: string }[] }) {
  const lead = (weekdayOf(days[0].day) + 6) % 7;
  const today = toDateInput();
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5 pb-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
        {days.map(({ day, kind, record, holidayName }) => (
          <div
            key={day}
            title={[dayKindLabel(kind), holidayName, record?.remarks].filter(Boolean).join(" — ")}
            className={`min-h-20 rounded-lg border p-1.5 text-xs sm:p-2 ${CELL_TONES[dayKindTone(kind)]} ${day === today ? "ring-2 ring-brand-500" : ""}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">{Number(day.slice(8))}</span>
              {record?.late && <span className="rounded bg-rose-600 px-1 text-[10px] font-semibold text-snow">LATE</span>}
            </div>
            <p className="mt-1 hidden truncate font-medium sm:block">{kind === "holiday" && holidayName && !record ? holidayName : dayKindLabel(kind)}</p>
            {record?.checkIn && (
              <p className="hidden truncate opacity-80 sm:block">
                {formatTime(record.checkIn)}{record.checkOut ? ` – ${formatTime(record.checkOut)}` : ""}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Small figures under a calendar: payable days and counts per status. */
export function SummaryStrip({ summary }: { summary: MonthSummary }) {
  const items: [string, number, Tone][] = [
    ["Present", summary.present, "green"],
    ["Half day", summary.half_day, "amber"],
    ["Absent", summary.absent, "red"],
    ["Paid leave", summary.paid_leave, "blue"],
    ["Unpaid leave", summary.unpaid_leave, "purple"],
    ["Holiday", summary.holiday, "teal"],
    ["Weekly off", summary.weekly_off, "indigo"],
    ["Not marked", summary.unmarked, "gray"],
    ["Late", summary.late, "red"],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="mr-2 rounded-lg bg-accent px-3 py-1.5 font-semibold text-snow">
        Payable {summary.payableDays} / {summary.daysInMonth} days
      </span>
      {items.filter(([, n]) => n > 0).map(([label, n, tone]) => (
        <Badge key={label} tone={tone}>{label}: {n}</Badge>
      ))}
    </div>
  );
}

export function workedText(r: AttendanceRecord | null) {
  if (r?.workedMinutes != null) return formatMinutes(r.workedMinutes);
  if (r?.checkIn && !r.checkOut) return r.day < toDateInput() ? "No check-out" : "Working…";
  return "—";
}
