import { after } from "next/server";
import { readJson, route } from "@/lib/api";
import { listNotifications, markRead } from "@/services/notification.service";
import { pollReminders } from "@/services/jobs.service";

/**
 * The bell calls this every 60 s. In REMINDER_MODE=poll that call also drives the reminder job:
 * it runs after the response is sent (so the bell stays fast), and only when due.
 */
export const GET = route({}, async ({ req, user }) => {
  after(() => pollReminders().catch((error) => console.error("[jobs] poll run failed", error)));
  return listNotifications(user, { limit: Number(req.nextUrl.searchParams.get("limit")) || 20 });
});

/** Body: { ids: string[] } or { all: true }; add { read: false } to mark as unread again. */
export const PATCH = route({}, async ({ req, user }) => {
  const body = (await readJson(req)) as { ids?: unknown; all?: boolean; read?: boolean };
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  await markRead(user, body.all === true ? "all" : ids, body.read !== false);
});
