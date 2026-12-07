import { after } from "next/server";
import { readJson, route } from "@/lib/api";
import { listNotifications, markRead } from "@/services/notification.service";
import { pollReminders } from "@/services/jobs.service";
import { pollEmailQueue } from "@/services/email-send.service";

/** Leaves time for a bulk email queue run after the response. */
export const maxDuration = 60;

/**
 * The bell calls this every 60 s. In REMINDER_MODE=poll that call also drives the background jobs
 * (reminders, and sending queued bulk emails): they run after the response is sent (so the bell
 * stays fast), and only when due.
 */
export const GET = route({}, async ({ req, user }) => {
  after(async () => {
    await pollReminders().catch((error) => console.error("[jobs] poll run failed", error));
    // Harmless in every mode: the queue's lock stops it doubling up with cron / the internal timer.
    await pollEmailQueue().catch((error) => console.error("[mail] queue run failed", error));
  });
  return listNotifications(user, { limit: Number(req.nextUrl.searchParams.get("limit")) || 20 });
});

/** Body: { ids: string[] } or { all: true }; add { read: false } to mark as unread again. */
export const PATCH = route({}, async ({ req, user }) => {
  const body = (await readJson(req)) as { ids?: unknown; all?: boolean; read?: boolean };
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  await markRead(user, body.all === true ? "all" : ids, body.read !== false);
});
