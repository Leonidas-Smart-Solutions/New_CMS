import { readJson, route } from "@/lib/api";
import { mailerInfo } from "@/lib/mailer";
import { can } from "@/lib/permissions";
import { generateLeadEmail, logGeneratedEmail } from "@/services/email-template.service";
import { brochureInfo, leadEmailHistory } from "@/services/email-send.service";

type P = { id: string };

/** GET → the outreach email filled in for this lead, plus whether it can be sent from the CRM. */
export const GET = route<P>({ permission: "leads.view" }, async ({ user, params }) => {
  const email = await generateLeadEmail(user, params.id);
  const canSend = can(user, "leads.sendEmail");
  const [history, brochure] = canSend ? await Promise.all([leadEmailHistory(user, params.id), brochureInfo()]) : [[], null];
  const mailer = mailerInfo();
  return {
    ...email,
    send: canSend ? { configured: mailer.configured, from: mailer.address, fromName: mailer.fromName, brochure: brochure?.filename ?? null, history } : null,
  };
});

/** POST { subject } → notes on the lead's timeline that the email was prepared / sent. */
export const POST = route<P>({ permission: "leads.edit" }, async ({ req, user, params }) => logGeneratedEmail(user, params.id, await readJson(req)));
