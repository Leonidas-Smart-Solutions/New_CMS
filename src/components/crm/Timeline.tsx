import { ACTIVITY_TYPES } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import type { ActivityRow } from "@/services/activity.service";
import { EmptyState, IconChip } from "@/components/ui/Card";
import { activityIcon } from "@/components/ui/Icon";

/** Full interaction history of a lead/client, newest first (Application Flows §J1). */
export function Timeline({ items }: { items: ActivityRow[] }) {
  if (!items.length) return <EmptyState icon="message">No activity yet.</EmptyState>;
  return (
    <ol className="space-y-0">
      {items.map((a, i) => (
        <li key={a._id} className="relative flex gap-3 pb-5 last:pb-0">
          {i < items.length - 1 && <span className="absolute left-[13px] top-8 bottom-0 w-px bg-slate-200" aria-hidden />}
          <IconChip name={activityIcon(a.type)} tone={ACTIVITY_TYPES.tone(a.type)} size="sm" />
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-sm">
              <span className="font-medium text-slate-900">{ACTIVITY_TYPES.label(a.type)}</span>
              <span className="text-slate-400"> · {a.user?.name ?? "System"} · {formatDateTime(a.occurredAt)}</span>
            </p>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
