import { readJson, route } from "@/lib/api";
import { generateLeadEmail, logGeneratedEmail } from "@/services/email-template.service";

type P = { id: string };

/** GET → the outreach email filled in for this lead. */
export const GET = route<P>({ permission: "leads.view" }, async ({ user, params }) => generateLeadEmail(user, params.id));

/** POST { subject } → notes on the lead's timeline that the email was prepared / sent. */
export const POST = route<P>({ permission: "leads.edit" }, async ({ req, user, params }) => logGeneratedEmail(user, params.id, await readJson(req)));
