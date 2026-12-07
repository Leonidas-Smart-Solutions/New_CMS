import "server-only";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { parse } from "@/lib/validation";
import { Setting, User } from "@/models";
import { audit, diff } from "./audit.service";
import { logActivity } from "./activity.service";
import { findLead } from "./lead-access";

/**
 * Outreach email generator: an admin-editable template with {{placeholders}} that are filled from the
 * lead (company, contact…) and the employee generating it (their name signs the email).
 */

export const EMAIL_PLACEHOLDERS = [
  { key: "companyName", label: "Lead's company name" },
  { key: "contactPerson", label: "Lead's contact person" },
  { key: "designation", label: "Contact's designation" },
  { key: "industry", label: "Lead's industry" },
  { key: "location", label: "Lead's location" },
  { key: "senderName", label: "Your name (the employee generating it)" },
  { key: "senderDesignation", label: "Your designation" },
  { key: "senderEmail", label: "Your email" },
  { key: "senderPhone", label: "Your phone" },
  { key: "orgName", label: "Company name (below)" },
  { key: "orgEmail", label: "Company email (below)" },
  { key: "orgWebsite", label: "Company website (below)" },
] as const;

export type EmailTemplate = { subject: string; body: string; orgName: string; orgEmail: string; orgWebsite: string };

const KEY = "email_template";

export const DEFAULT_EMAIL_TEMPLATE: EmailTemplate = {
  orgName: "Leonidas Smart Solutions",
  orgEmail: "leonidassmartsolutions@gmail.com",
  orgWebsite: "https://www.leonidassmartsolutions.in",
  subject: "Helping {{companyName}} grow — {{orgName}}",
  body: `Hello to the Team {{companyName}},

My name is {{senderName}}, and I am reaching out on behalf of {{orgName}}.

We help businesses strengthen their digital presence, attract potential customers, improve operational efficiency and accelerate business growth through affordable, customised solutions tailored to their requirements.

Our Services:

Social media & Digital Marketing: Social media management, content creation, reels, video editing, Meta Ads, branding, online reputation management and customer acquisition.

IT & Development: Website and e-commerce development, software solutions, mobile and web applications, domain and hosting services, business email, CRM, automation and technical support.

Business Growth & Development: B2B and international lead generation, sales support, advertising and end-to-end digital business solutions.

We would welcome the opportunity to have a brief discussion, understand your business requirements and explore how our services can support your business growth.

For a better understanding of our services and capabilities, please refer to our attached company brochure and visit our website mentioned below.

We look forward to connecting with you and exploring potential opportunities to work together.

Best regards,
{{senderName}}

{{orgName}}
Email: {{orgEmail}}
Website: {{orgWebsite}}`,
};

export async function getEmailTemplate(): Promise<EmailTemplate> {
  const saved = await Setting.findOne({ key: KEY }).lean();
  return { ...DEFAULT_EMAIL_TEMPLATE, ...((saved?.values as Partial<EmailTemplate>) ?? {}) };
}

const templateSchema = z.object({
  subject: z.string({ error: "Subject is required" }).trim().min(3, "Subject is required").max(200, "Keep the subject under 200 characters"),
  body: z.string({ error: "Email text is required" }).trim().min(20, "Write the email text").max(10_000, "Keep the email under 10,000 characters"),
  orgName: z.string().trim().min(1, "Company name is required").max(100),
  orgEmail: z.email("Enter a valid email").trim().max(200),
  orgWebsite: z.string().trim().max(300).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), "Start the website with https://"),
});

export async function saveEmailTemplate(actor: SessionUser, body: unknown) {
  const input = parse(templateSchema, body);
  const before = await getEmailTemplate();
  await Setting.updateOne({ key: KEY }, { values: input }, { upsert: true });
  await audit({ user: actor._id, action: "update", entity: "setting", entityCode: KEY, changes: diff(before, input) });
}

/** Replaces {{key}} with values; unknown or empty placeholders become "" (never left as raw braces). */
function fill(text: string, values: Record<string, string>) {
  return text
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

type LeadFields = { companyName: string; contactPerson: string; designation?: string | null; industry?: string | null; location?: string | null };
export type Sender = { name: string; email: string; phone?: string | null; designation?: string | null };

/** The employee whose name signs the email. */
export async function loadSender(user: SessionUser): Promise<Sender> {
  const me = await User.findById(user._id).select("name email phone designation").lean();
  return { name: me?.name ?? user.name, email: me?.email ?? user.email, phone: me?.phone, designation: me?.designation };
}

/** Fills a subject + body (the saved template, or one edited for a bulk send) for one lead. */
export function renderEmail(text: { subject: string; body: string }, lead: LeadFields, sender: Sender, org: Pick<EmailTemplate, "orgName" | "orgEmail" | "orgWebsite">) {
  const values: Record<string, string> = {
    companyName: lead.companyName,
    contactPerson: lead.contactPerson,
    designation: lead.designation ?? "",
    industry: lead.industry ?? "",
    location: lead.location ?? "",
    senderName: sender.name,
    senderDesignation: sender.designation ?? "",
    senderEmail: sender.email,
    senderPhone: sender.phone ? `+${sender.phone.replace(/^\+/, "")}` : "",
    orgName: org.orgName,
    orgEmail: org.orgEmail,
    orgWebsite: org.orgWebsite,
  };
  return { subject: fill(text.subject, values).replace(/\s+/g, " ").trim(), body: fill(text.body, values).trim() };
}

/** The template filled in for one lead (the employee must be able to see it). */
export async function generateLeadEmail(user: SessionUser, leadId: string) {
  const [lead, template, sender] = await Promise.all([findLead(user, leadId), getEmailTemplate(), loadSender(user)]);
  return { to: lead.email ?? "", ...renderEmail(template, lead, sender, template), leadCode: lead.leadCode };
}

/** Notes on the lead's timeline that the email was generated (and, optionally, sent from the user's mail app). */
export async function logGeneratedEmail(user: SessionUser, leadId: string, body: unknown) {
  const { subject } = parse(z.object({ subject: z.string().trim().min(1).max(200) }), body);
  const lead = await findLead(user, leadId);
  await logActivity({ lead: lead._id, client: lead.client, type: "email", user: user._id, description: `Intro email prepared: “${subject}”`, meta: { generated: true } });
}
