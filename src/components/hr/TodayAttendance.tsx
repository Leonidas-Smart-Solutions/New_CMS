import Link from "next/link";
import { formatDay, formatMinutes, formatTime, toDateInput } from "@/lib/dates";
import type { AttendanceRecord } from "@/services/attendance.service";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ActionButton } from "@/components/forms/ActionButton";
import { DayBadge } from "./attendance-ui";

const minutesSince = (from: string, to = Date.now()) => Math.max(0, Math.round((to - new Date(from).getTime()) / 60_000));

/**
 * "Today" card: Check in → Start/End break → Check out. Shown on the dashboard and the Attendance page,
 * so every employee can mark attendance from wherever they land.
 */
export function TodayAttendance({ record, officeStart, showLink = false }: { record: AttendanceRecord | null; officeStart: string; showLink?: boolean }) {
  const breaks = record?.breaks ?? [];
  const onBreak = breaks.find((b) => !b.end);
  const breakTotal = breaks.reduce((t, b) => t + minutesSince(b.start, b.end ? new Date(b.end).getTime() : Date.now()), 0);
  const working = !!record?.checkIn && !record.checkOut;
  const workedSoFar = record?.checkIn ? (record.workedMinutes ?? Math.max(0, minutesSince(record.checkIn) - breakTotal)) : null;
  const post = (action: string, label: string, confirmText: string, variant?: "secondary" | "ghost") => (
    <ActionButton label={label} variant={variant} confirmText={confirmText} action={{ url: "/api/attendance", extra: { action }, submitLabel: label }} />
  );

  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${onBreak ? "bg-amber-50 text-amber-600" : working ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-600"}`}>
            <Icon name="attendance" className="h-6 w-6" />
          </span>
          <div>
            <p className="text-sm text-slate-500">
              Today · {formatDay(toDateInput())}
              {showLink && <> · <Link href="/attendance" className="link">My attendance</Link></>}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {record ? <DayBadge kind={record.status} late={record.late} /> : <Badge>Not checked in</Badge>}
              {onBreak && <Badge tone="amber" dot>On break since {formatTime(onBreak.start)}</Badge>}
              {record?.checkIn && <span>In <strong>{formatTime(record.checkIn)}</strong></span>}
              {record?.checkOut && <span>Out <strong>{formatTime(record.checkOut)}</strong></span>}
              {workedSoFar != null && <span className="text-slate-600">Worked <strong>{formatMinutes(workedSoFar)}</strong>{working && " so far"}</span>}
              {breaks.length > 0 && <span className="text-slate-500">Breaks {breaks.length} · {formatMinutes(breakTotal)}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!record && post("in", "Check in", `Check in now? Office starts at ${officeStart}.`)}
          {working && !onBreak && post("break_start", "Start break", "Start a break now? Break time is not counted as work.", "secondary")}
          {working && onBreak && post("break_end", "End break", "End your break and get back to work?")}
          {working && post("out", "Check out", onBreak ? "You're on a break — checking out will end it. Check out for the day?" : "Check out for the day?", onBreak ? "ghost" : "secondary")}
          {record?.checkOut && <span className="text-sm text-emerald-700">Done for today ✓</span>}
          {record && !record.checkIn && (
            <span className="text-sm text-slate-500">{record.source === "leave" ? "On approved leave — enjoy your day" : "Marked by HR — no check-in needed"}</span>
          )}
        </div>
      </div>
    </Card>
  );
}
