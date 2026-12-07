import { route } from "@/lib/api";
import { mailerInfo } from "@/lib/mailer";
import { testMailbox } from "@/services/email-send.service";

export const maxDuration = 60;

/** GET → the company mailbox setup (never the password). */
export const GET = route({ permission: "settings.manage" }, async () => mailerInfo());

/** POST → checks the login and sends a test email to the signed-in admin. */
export const POST = route({ permission: "settings.manage" }, async ({ user }) => testMailbox(user));
