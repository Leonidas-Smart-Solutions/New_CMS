import { requireUser } from "@/lib/auth";
import { NOTIFICATION_GROUPS, notificationGroupOf, type NotificationGroup } from "@/lib/constants";
import { formatDay, formatTime, toDateInput } from "@/lib/dates";
import { notificationHistory, type NotificationRow } from "@/services/notification.service";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { OptionBadge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/DataTable";
import { Icon, type IconName } from "@/components/ui/Icon";
import { FilterBar, Tabs } from "@/components/forms/FilterBar";
import { optionsOf } from "@/components/forms/definitions";
import { MarkAllRead, NotificationActions } from "./NotificationActions";

export const metadata = { title: "Notifications" };

const GROUP_ICON: Record<NotificationGroup, IconName> = {
  leads: "leads",
  appointments: "appointments",
  followups: "followups",
  clients: "clients",
  hr: "attendance",
};

/** Every notification the signed-in employee has ever received, newest first, grouped by day. */
export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const user = await requireUser();
  const params = await searchParams;
  const result = await notificationHistory(user, params);

  // Group the page's rows by calendar day (Today / Yesterday / date).
  const today = toDateInput();
  const yesterday = toDateInput(new Date(Date.now() - 86_400_000));
  const days = new Map<string, NotificationRow[]>();
  for (const n of result.data) {
    const day = toDateInput(new Date(n.createdAt));
    days.set(day, [...(days.get(day) ?? []), n]);
  }
  const dayLabel = (day: string) => (day === today ? "Today" : day === yesterday ? "Yesterday" : formatDay(day));

  return (
    <>
      <PageHeader
        icon="bell"
        title="Notifications"
        subtitle={`${result.all} in your history · ${result.unread} unread`}
        actions={<MarkAllRead unread={result.unread} />}
      />
      <Card padded={false}>
        <Tabs
          name="status"
          tabs={[
            { value: "", label: "All", count: result.all },
            { value: "unread", label: "Unread", count: result.unread },
            { value: "read", label: "Read" },
          ]}
        />
        <FilterBar
          filters={[
            { name: "q", label: "Search notifications…", type: "search" },
            { name: "group", label: "Category", type: "select", options: optionsOf(NOTIFICATION_GROUPS) },
            { name: "from", label: "From", type: "date" },
            { name: "to", label: "to", type: "date" },
          ]}
        />
        {result.data.length === 0 ? (
          <EmptyState icon="bell">{result.all ? "No notifications match these filters." : "No notifications yet — they'll appear here as work comes your way."}</EmptyState>
        ) : (
          [...days].map(([day, items]) => (
            <section key={day} aria-label={dayLabel(day)}>
              <h2 className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/95 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 backdrop-blur">{dayLabel(day)}</h2>
              <ul className="divide-y divide-slate-100">
                {items.map((n) => {
                  const group = notificationGroupOf(n.type);
                  return (
                    <li key={n._id} className={`flex flex-wrap items-start gap-3 px-5 py-3.5 sm:flex-nowrap ${n.isRead ? "" : "bg-brand-50/40"}`}>
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                        <Icon name={GROUP_ICON[group]} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          {!n.isRead && <span className="h-2 w-2 rounded-full bg-brand-600" aria-label="Unread" />}
                          <span className={n.isRead ? "text-slate-700" : "font-semibold text-slate-900"}>{n.title}</span>
                          <OptionBadge of={NOTIFICATION_GROUPS} value={group} />
                        </p>
                        <p className="mt-0.5 break-words text-sm text-slate-600">{n.message}</p>
                        <p className="mt-1 text-xs text-slate-400">{formatTime(n.createdAt)}</p>
                      </div>
                      <NotificationActions id={n._id} link={n.link} isRead={n.isRead} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        <Pagination total={result.total} page={result.page} limit={result.limit} params={params} basePath="/notifications" />
      </Card>
    </>
  );
}
