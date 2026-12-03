import Link from "next/link";
import type { Balance, LeaveTypeRow } from "@/services/leave.service";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ActionButton } from "@/components/forms/ActionButton";
import { applyLeaveFields } from "@/components/forms/definitions";

/** Leave balance tiles + "Apply for leave" (dashboard and Leaves page). Types come from HR's leave policy. */
export function LeaveSummary({ balances, types, pendingApprovals = 0, showLink = false }: {
  balances: Balance[];
  types: LeaveTypeRow[];
  pendingApprovals?: number;
  showLink?: boolean;
}) {
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-3">
          {balances.map((b) => (
            <div key={b.type} className="min-w-36 rounded-xl border border-slate-200 px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Badge tone={b.tone}>{b.code}</Badge>
                <span className="truncate">{b.name}</span>
              </p>
              {b.available != null ? (
                <p className="mt-1 text-xl font-semibold text-slate-900">
                  {b.available}
                  <span className="text-sm font-normal text-slate-400"> / {(b.entitled ?? 0) + b.carriedForward + b.adjusted} left</span>
                </p>
              ) : (
                <p className="mt-1 text-xl font-semibold text-slate-900">
                  {b.used}
                  <span className="text-sm font-normal text-slate-400"> taken{b.paid ? "" : " · unpaid"}</span>
                </p>
              )}
              {b.pending > 0 && <p className="text-xs text-amber-700">{b.pending} pending</p>}
              {b.carriedForward > 0 && <p className="text-xs text-slate-500">incl. {b.carriedForward} carried forward</p>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {pendingApprovals > 0 && (
            <Link href="/leaves?tab=approvals" className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100">
              {pendingApprovals} leave request{pendingApprovals > 1 ? "s" : ""} to approve →
            </Link>
          )}
          {showLink && <Link href="/leaves" className="link text-sm">My leaves</Link>}
          {types.length > 0 && (
            <ActionButton label="Apply for leave" columns={2} fields={applyLeaveFields(types, balances)} action={{ url: "/api/leaves", submitLabel: "Submit request" }} />
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Rules for each leave type are on <Link href="/leaves?tab=policy" className="link">Leaves → Leave policy</Link>.
      </p>
    </Card>
  );
}
