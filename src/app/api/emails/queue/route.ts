import { after } from "next/server";
import { route } from "@/lib/api";
import { emailQueueOverview, pollEmailQueue } from "@/services/email-send.service";

/** The queue worker runs after the response, for up to MAIL_QUEUE_RUN_SECONDS. */
export const maxDuration = 60;

/**
 * GET → recent bulk batches with progress and the queue's state. The bulk email page polls this
 * while a batch is going out, and each poll also keeps the queue worker moving (no scheduler needed).
 */
export const GET = route({ permission: "leads.bulkEmail" }, async ({ user }) => {
  after(() => pollEmailQueue().catch((e) => console.error("[mail] queue run failed", e)));
  return emailQueueOverview(user);
});
