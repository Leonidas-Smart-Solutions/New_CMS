import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { EMAIL_PLACEHOLDERS, getEmailTemplate } from "@/services/email-template.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Form } from "@/components/forms/Form";
import { mailerInfo } from "@/lib/mailer";
import { brochureInfo } from "@/services/email-send.service";
import { BrochureCard, MailboxCard } from "./MailboxSettings";

export const metadata = { title: "Email template" };

/** Admin edits the outreach email used by "Generate email" on leads. */
export default async function EmailTemplatePage() {
  await requireUser("settings.manage");
  const [t, brochure] = await Promise.all([getEmailTemplate(), brochureInfo()]);
  return (
    <>
      <PageHeader
        title="Outreach email template"
        icon="email"
        subtitle="Employees click Generate email on a lead and get this email filled in with that lead's details and their own name."
        actions={<Link className="link text-sm" href="/settings">← Back to settings</Link>}
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <Form
            columns={2}
            fields={[
              { name: "orgName", label: "Company name", required: true, maxLength: 100, defaultValue: t.orgName },
              { name: "orgEmail", label: "Company email", type: "email", required: true, defaultValue: t.orgEmail },
              { name: "orgWebsite", label: "Website", type: "url", maxLength: 300, defaultValue: t.orgWebsite, wide: true },
              { name: "subject", label: "Subject", required: true, minLength: 3, maxLength: 200, defaultValue: t.subject, wide: true },
              { name: "body", label: "Email text", type: "textarea", required: true, minLength: 20, maxLength: 10_000, rows: 22, defaultValue: t.body, wide: true },
            ]}
            action={{ url: "/api/settings/email-template", method: "PUT", submitLabel: "Save template" }}
          />
        </Card>
        <div className="space-y-5">
        <MailboxCard mailer={mailerInfo()} />
        <BrochureCard brochure={brochure} />
        <Card title="Placeholders">
          <p className="mb-3 text-sm text-slate-500">Type these anywhere in the subject or text — they&apos;re replaced for each lead.</p>
          <ul className="space-y-2 text-sm">
            {EMAIL_PLACEHOLDERS.map((p) => (
              <li key={p.key} className="flex flex-col">
                <code className="w-fit rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">{`{{${p.key}}}`}</code>
                <span className="text-xs text-slate-500">{p.label}</span>
              </li>
            ))}
          </ul>
        </Card>
        </div>
      </div>
    </>
  );
}
