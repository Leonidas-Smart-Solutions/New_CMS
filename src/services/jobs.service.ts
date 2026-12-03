import "server-only";
import { addMinutes } from "@/lib/dates";
import { JobRun } from "@/models";
import { runReminders } from "./reminder.service";

/**
 * How background jobs (reminders, "missed" marking, manager digests) get triggered.
 * Set REMINDER_MODE in the environment:
 *
 *  - "poll"     (default) Traffic-driven. The notification bell already asks the server for news every
 *               60 s; when it does, the server runs the job in the background if it is due. No scheduler
 *               needed, so it works on Vercel Hobby. Jobs run only while someone has the app open,
 *               which is fine during office hours.
 *  - "cron"     An external scheduler calls /api/cron/reminders every few minutes (Vercel Pro cron,
 *               cron-job.org, GitHub Actions, AWS EventBridge). Most punctual; needs a scheduler.
 *  - "internal" A timer inside the server process. Only for an always-on server (local dev, EC2,
 *               a container). Does nothing useful on serverless hosts, so it falls back to "poll" there.
 *  - "off"      Never run automatically (only manual calls to /api/cron/reminders).
 *
 * /api/cron/reminders works in every mode, so a daily cron can back up "poll" mode.
 * Running the job twice is harmless: every notification has a dedupe key.
 */
export type JobMode = "poll" | "cron" | "internal" | "off";
const MODES: JobMode[] = ["poll", "cron", "internal", "off"];

/** True on hosts where in-process timers don't survive between requests. */
const serverless = () => Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);

export function reminderMode(): JobMode {
  const raw = process.env.REMINDER_MODE?.trim().toLowerCase() as JobMode | undefined;
  // Older setting: ENABLE_INTERNAL_SCHEDULER=true meant "internal".
  const mode: JobMode = raw && MODES.includes(raw) ? raw : process.env.ENABLE_INTERNAL_SCHEDULER === "true" ? "internal" : "poll";
  return mode === "internal" && serverless() ? "poll" : mode;
}

/** Minutes between runs (REMINDER_INTERVAL_MINUTES, default 5). */
export function reminderInterval() {
  const n = Number(process.env.REMINDER_INTERVAL_MINUTES);
  return Number.isFinite(n) && n >= 1 ? n : 5;
}

type Trigger = "poll" | "cron" | "internal";
export type JobOutcome<T> = { ran: false; reason: "not_due" } | { ran: true; result: T } | { ran: true; error: string };

const isDuplicateKey = (e: unknown) => (e as { code?: number })?.code === 11000;

/**
 * Runs `fn` as job `name`. With `force` (cron / manual) it always runs; otherwise it runs only
 * when due, and the atomic claim on `nextRunAt` stops parallel servers or requests from doubling up.
 */
export async function runJob<T>(name: string, fn: () => Promise<T>, opts: { trigger: Trigger; everyMinutes: number; force?: boolean }): Promise<JobOutcome<T>> {
  const now = new Date();
  const claim = { $set: { nextRunAt: addMinutes(now, opts.everyMinutes), startedAt: now, trigger: opts.trigger } };
  const filter = opts.force ? { name } : { name, $or: [{ nextRunAt: { $lte: now } }, { nextRunAt: null }] };
  try {
    // Not due → the filter misses the existing row and the upsert hits the unique name → E11000.
    await JobRun.findOneAndUpdate(filter, claim, { upsert: true });
  } catch (error) {
    if (isDuplicateKey(error)) return { ran: false, reason: "not_due" };
    throw error;
  }

  try {
    const result = await fn();
    await JobRun.updateOne({ name }, { $set: { finishedAt: new Date(), lastResult: result, lastError: null }, $inc: { runs: 1 } });
    return { ran: true, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[jobs] ${name} failed`, error);
    await JobRun.updateOne({ name }, { $set: { finishedAt: new Date(), lastError: message }, $inc: { runs: 1 } }).catch(() => {});
    return { ran: true, error: message };
  }
}

export const runReminderJob = (trigger: Trigger, force = false) =>
  runJob("reminders", () => runReminders(), { trigger, everyMinutes: reminderInterval(), force });

/**
 * "poll" mode hook, called after a normal request (the notification bell). A per-instance
 * throttle keeps it to at most one database check a minute however many tabs are open.
 */
let nextCheck = 0;
export async function pollReminders() {
  if (reminderMode() !== "poll" || Date.now() < nextCheck) return;
  nextCheck = Date.now() + 60_000;
  await runReminderJob("poll");
}

/** Last run, for admins / health checks. */
export async function reminderStatus() {
  const job = await JobRun.findOne({ name: "reminders" }).lean();
  return {
    mode: reminderMode(),
    everyMinutes: reminderInterval(),
    lastStartedAt: job?.startedAt ?? null,
    lastFinishedAt: job?.finishedAt ?? null,
    nextRunAt: job?.nextRunAt ?? null,
    lastTrigger: job?.trigger ?? null,
    lastError: job?.lastError ?? null,
    lastResult: job?.lastResult ?? null,
  };
}
