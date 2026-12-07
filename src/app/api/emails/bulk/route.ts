import { after } from "next/server";
import { readJson, readQuery, route } from "@/lib/api";
import { bulkEmailCandidates, pollEmailQueue, queueBulkEmails } from "@/services/email-send.service";

/** The queue worker runs after the response (see services/email-send.service.ts). */
export const maxDuration = 60;

/** GET ?<leads list filters> → leads with an email address that a bulk send can go to. */
export const GET = route({ permission: "leads.bulkEmail" }, async ({ req, user }) => bulkEmailCandidates(user, readQuery(req)));

/** POST { leadIds, subject, body, attachBrochure, attachmentIds, resend } → queues one filled-in email per lead and starts sending. */
export const POST = route({ permission: "leads.bulkEmail" }, async ({ req, user }) => {
  const result = await queueBulkEmails(user, await readJson(req));
  if (result.queued) after(() => pollEmailQueue().catch((e) => console.error("[mail] queue run failed", e)));
  return result;
});
