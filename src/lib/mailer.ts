import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { ImapFlow } from "imapflow";

/**
 * Sending through the company's shared mailbox (GoDaddy Titan by default, any SMTP/IMAP host works).
 * Each message goes out over SMTP, then the identical raw message is appended to the mailbox's
 * "Sent" folder over IMAP, so it shows up there like mail sent from Titan's own webmail.
 *
 * Everything is configured in the environment (see .env.example) — the password never touches the database.
 */

const flag = (v: string | undefined, fallback: boolean) => (v == null || v === "" ? fallback : !/^(false|0|no|off)$/i.test(v.trim()));
const num = (v: string | undefined, fallback: number, min = 0) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : fallback;
};

export function mailConfig() {
  const user = process.env.MAIL_USER?.trim() ?? "";
  const pass = process.env.MAIL_PASSWORD ?? "";
  const smtpPort = num(process.env.SMTP_PORT, 465, 1);
  return {
    configured: Boolean(user && pass),
    user,
    pass,
    fromName: process.env.MAIL_FROM_NAME?.trim() ?? "",
    smtpHost: process.env.SMTP_HOST?.trim() || "smtp.titan.email",
    smtpPort,
    /** PLAIN or LOGIN; empty lets the server choose. */
    smtpAuthMethod: (process.env.SMTP_AUTH_METHOD ?? "").trim().toUpperCase(),
    imapHost: process.env.IMAP_HOST?.trim() || "imap.titan.email",
    imapPort: num(process.env.IMAP_PORT, 993, 1),
    /** Gmail / Google Workspace file SMTP mail in Sent themselves → set MAIL_SAVE_TO_SENT=false there. */
    saveToSent: flag(process.env.MAIL_SAVE_TO_SENT, true),
    /** Pause between bulk messages, so the provider doesn't flag the mailbox. */
    delaySeconds: num(process.env.MAIL_DELAY_SECONDS, 5),
    /** Most messages the queue sends per day (Titan's limits depend on the plan). */
    dailyLimit: num(process.env.MAIL_DAILY_LIMIT, 200, 1),
  };
}

/** What the UI may know about the mailbox (never the password). */
export function mailerInfo() {
  const c = mailConfig();
  return { configured: c.configured, address: c.user, fromName: c.fromName, delaySeconds: c.delaySeconds, dailyLimit: c.dailyLimit, saveToSent: c.saveToSent };
}
export type MailerInfo = ReturnType<typeof mailerInfo>;

export type OutgoingMail = {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  /** Reply-To, e.g. the employee who sent it, so answers reach them too. */
  replyTo?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

/** Provider refusals that mean "slow down", not "this address is bad": stop the queue instead of hammering. */
export const isRateLimitError = (message: string) => /limit|too many|throttl|\b421\b|\b450\b|\b451\b|\b452\b|\b554 5\.7\.1\b/i.test(message);

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain-text template → simple HTML (paragraphs, line breaks, clickable links) so it reads well in every client. */
export function textToHtml(text: string) {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => escapeHtml(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>"));
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1f2937">${paragraphs.map((p) => `<p style="margin:0 0 14px">${p}</p>`).join("")}</div>`;
}

const quoteName = (name: string) => `"${name.replace(/["\\\r\n]/g, "")}"`;

/**
 * One connection to the mailbox, reused for every message of a run (single send or a bulk batch).
 * Always `close()` it.
 */
export class MailSession {
  private smtp: Transporter;
  private imap: ImapFlow | null = null;
  private sentFolder: string | null = null;
  private cfg = mailConfig();

  constructor() {
    if (!this.cfg.configured) throw new Error("The company mailbox isn't set up (MAIL_USER / MAIL_PASSWORD)");
    this.smtp = nodemailer.createTransport({
      host: this.cfg.smtpHost,
      port: this.cfg.smtpPort,
      secure: this.cfg.smtpPort === 465,
      // Any port but 465 must upgrade with STARTTLS, so the password never crosses the network unencrypted.
      requireTLS: this.cfg.smtpPort !== 465,
      auth: { user: this.cfg.user, pass: this.cfg.pass },
      connectionTimeout: 20_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
      ...(this.cfg.smtpAuthMethod ? { authMethod: this.cfg.smtpAuthMethod } : {}),
    });
  }

  /** Checks the SMTP login (and IMAP when copies go to Sent). Throws with the server's reason. */
  async verify() {
    await this.smtp.verify();
    if (this.cfg.saveToSent) await this.openSent();
  }

  private async openSent() {
    if (this.imap) return;
    const imap = new ImapFlow({
      host: this.cfg.imapHost,
      port: this.cfg.imapPort,
      secure: true,
      auth: { user: this.cfg.user, pass: this.cfg.pass },
      logger: false,
    });
    // A dropped IMAP connection must not crash the server process.
    imap.on("error", (e: Error) => console.warn("[mail] IMAP error", e.message));
    await imap.connect();
    const boxes = await imap.list();
    const sent = boxes.find((b) => b.specialUse === "\\Sent") ?? boxes.find((b) => /^(sent|sent items|sent messages)$/i.test(b.name));
    this.sentFolder = sent?.path ?? "Sent";
    this.imap = imap;
  }

  /**
   * Sends one message. Returns whether a copy reached the Sent folder; that part is best-effort —
   * the mail is already delivered when it fails, so it never turns a send into a failure.
   */
  async send(mail: OutgoingMail): Promise<{ messageId: string; savedToSent: boolean; sentFolderError?: string }> {
    const from = this.cfg.fromName ? `${quoteName(this.cfg.fromName)} <${this.cfg.user}>` : this.cfg.user;
    const composer = new MailComposer({
      from,
      to: mail.toName ? `${quoteName(mail.toName)} <${mail.to}>` : mail.to,
      replyTo: mail.replyTo && mail.replyTo.toLowerCase() !== this.cfg.user.toLowerCase() ? mail.replyTo : undefined,
      subject: mail.subject,
      text: mail.text,
      html: textToHtml(mail.text),
      attachments: mail.attachments,
    });
    const node = composer.compile();
    const messageId = node.messageId();
    // Built once, so the copy in Sent is byte-for-byte what was delivered.
    const raw = await node.build();
    await this.smtp.sendMail({ envelope: { from: this.cfg.user, to: [mail.to] }, raw });

    if (!this.cfg.saveToSent) return { messageId, savedToSent: false };
    try {
      await this.openSent();
      await this.imap!.append(this.sentFolder!, raw, ["\\Seen"], new Date());
      return { messageId, savedToSent: true };
    } catch (e) {
      const message = (e as { responseText?: string }).responseText || (e as Error).message;
      console.warn("[mail] sent, but could not save to Sent folder:", message);
      return { messageId, savedToSent: false, sentFolderError: message };
    }
  }

  async close() {
    if (this.imap) await this.imap.logout().catch(() => {});
    this.imap = null;
    this.smtp.close();
  }
}

/** Turns SMTP/IMAP errors into something an employee can act on. */
export function mailErrorMessage(e: unknown) {
  const err = e as { responseCode?: number; response?: string; responseText?: string; code?: string; message?: string };
  if (err.code === "EAUTH" || err.responseCode === 535 || /authenticat/i.test(err.responseText ?? ""))
    return "The mailbox refused the login — check MAIL_USER / MAIL_PASSWORD and that third-party (IMAP/SMTP) access is enabled in Titan.";
  if (err.code === "ETIMEDOUT" || err.code === "ECONNECTION" || err.code === "ESOCKET") return `Couldn't reach the mail server (${err.code}). Try again shortly.`;
  return (err.response || err.responseText || err.message || "Sending failed").slice(0, 500);
}
