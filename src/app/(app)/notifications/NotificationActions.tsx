"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";

/** Open (marks it read, then follows the link) and the read / unread toggle for one notification. */
export function NotificationActions({ id, link, isRead }: { id: string; link?: string; isRead: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const setRead = async (read: boolean) => {
    setPending(true);
    try {
      await api("/api/notifications", { method: "PATCH", body: { ids: [id], read } });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const open = async () => {
    if (!isRead) await api("/api/notifications", { method: "PATCH", body: { ids: [id] } }).catch(() => {});
    if (link) router.push(link);
  };

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {link && <Button size="sm" variant="secondary" onClick={open}>Open</Button>}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setRead(!isRead)}>
        {isRead ? "Mark unread" : "Mark read"}
      </Button>
    </div>
  );
}

/** "Mark all as read" for the whole history. */
export function MarkAllRead({ unread }: { unread: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  if (!unread) return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await api("/api/notifications", { method: "PATCH", body: { all: true } });
          router.refresh();
        } finally {
          setPending(false);
        }
      }}
    >
      Mark all as read ({unread})
    </Button>
  );
}
