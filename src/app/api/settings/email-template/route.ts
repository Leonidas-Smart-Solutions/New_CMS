import { readJson, route } from "@/lib/api";
import { getEmailTemplate, saveEmailTemplate } from "@/services/email-template.service";

export const GET = route({ permission: "settings.manage" }, async () => getEmailTemplate());

/** Body: { subject, body, orgName, orgEmail, orgWebsite } */
export const PUT = route({ permission: "settings.manage" }, async ({ req, user }) => saveEmailTemplate(user, await readJson(req)));
