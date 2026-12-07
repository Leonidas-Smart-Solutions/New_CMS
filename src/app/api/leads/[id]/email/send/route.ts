import { readJson, route } from "@/lib/api";
import { sendLeadEmail } from "@/services/email-send.service";

type P = { id: string };

/** Sending can take a while (SMTP + copy to Sent, plus an attachment). */
export const maxDuration = 60;

/** POST { subject, body, attachBrochure, attachmentIds } → sends the email to the lead now from the company mailbox. */
export const POST = route<P>({ permission: "leads.sendEmail" }, async ({ req, user, params }) => sendLeadEmail(user, params.id, await readJson(req)));
