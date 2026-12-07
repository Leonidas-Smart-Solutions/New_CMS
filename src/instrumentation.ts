/**
 * Runs once when the server starts. Only REMINDER_MODE=internal starts a timer here, for an
 * always-on server (local dev, EC2, one container). The other modes need nothing at startup:
 * "poll" piggybacks on the notification bell, "cron" waits for /api/cron/reminders.
 * See src/services/jobs.service.ts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { reminderMode, reminderInterval, runReminderJob } = await import("./services/jobs.service");
  const mode = reminderMode();
  console.log(`[jobs] reminder mode: ${mode}`);
  if (mode !== "internal") return;

  const { connectDB } = await import("./lib/db");
  const { runEmailQueue } = await import("./services/email-send.service");
  const every = reminderInterval();
  const tick = async () => {
    try {
      await connectDB();
      await runReminderJob("internal");
    } catch (error) {
      console.error("[jobs] reminder run failed", error);
    }
  };
  // Bulk emails: check the queue often; runEmailQueue does nothing when it's empty, paused or already running.
  const mailTick = async () => {
    try {
      await connectDB();
      await runEmailQueue("internal");
    } catch (error) {
      console.error("[mail] queue run failed", error);
    }
  };
  setTimeout(tick, 30_000);
  // Wake every minute; runJob only works when the job is due, so several servers can share it.
  setInterval(tick, 60_000).unref();
  setInterval(mailTick, 15_000).unref();
  console.log(`[jobs] reminder job running every ${every} minutes`);
}
