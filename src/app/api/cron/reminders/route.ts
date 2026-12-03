import { publicRoute } from "@/lib/api";
import { unauthorized } from "@/lib/errors";
import { safeEqual } from "@/lib/security";
import { reminderStatus, runReminderJob } from "@/services/jobs.service";

/**
 * Runs the reminder job now. Works in every REMINDER_MODE:
 *  - "cron" mode: call it every 5 minutes from a scheduler (Vercel Pro cron, cron-job.org,
 *    GitHub Actions, AWS EventBridge).
 *  - "poll" mode: optional backup, e.g. the daily Vercel Hobby cron in vercel.json.
 * Needs `Authorization: Bearer <CRON_SECRET>`. Vercel Cron sends that header itself when CRON_SECRET is set.
 * `?status=1` returns the last run instead of running.
 */
const handler = publicRoute(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw unauthorized("Invalid cron secret");
  if (req.nextUrl.searchParams.get("status")) return reminderStatus();
  const outcome = await runReminderJob("cron", true);
  return { ...outcome, status: await reminderStatus() };
});

export { handler as GET, handler as POST };
