"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { formatDateTime } from "@/lib/dates";
import { Icon } from "@/components/ui/Icon";

type Item = { _id: string; title: string; message: string; link?: string; isRead: boolean; createdAt: string };

/** Bell with unread count; polls every 60 s while visible (Application Flows §I2). */
export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api<{ data: Item[]; unread: number }>("/api/notifications")
      .then((r) => (setItems(r.data), setUnread(r.unread)))
      .catch(() => {});
  }, []);

  // Every 60 s while the tab is visible (also drives REMINDER_MODE=poll); refresh on return to the tab.
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const openItem = async (item: Item) => {
    if (!item.isRead) await api("/api/notifications", { method: "PATCH", body: { ids: [item._id] } }).catch(() => {});
    setOpen(false);
    load();
    if (item.link) router.push(item.link);
  };

  const readAll = async () => {
    await api("/api/notifications", { method: "PATCH", body: { all: true } }).catch(() => {});
    load();
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications (${unread} unread)`}>
        <Icon name="bell" className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-rose-500 px-1 text-center text-[11px] font-semibold leading-5 text-snow ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && <button type="button" className="link text-xs" onClick={readAll}>Mark all as read</button>}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {items.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-slate-500">
                <Icon name="inbox" className="h-8 w-8 text-slate-300" />
                You&apos;re all caught up.
              </li>
            )}
            {items.map((n) => (
              <li key={n._id}>
                <button type="button" onClick={() => openItem(n)} className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${n.isRead ? "" : "bg-brand-50/50"}`}>
                  <p className={`flex items-center gap-2 text-sm ${n.isRead ? "text-slate-700" : "font-semibold text-slate-900"}`}>
                    {!n.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">{n.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                </button>
              </li>
            ))}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-slate-50">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
