import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { EMAIL_PLACEHOLDERS, getEmailTemplate, loadSender } from "@/services/email-template.service";
import { Card } from "@/components/ui/Card";
import { mailerInfo } from "@/lib/mailer";
import { listSharedFiles } from "@/services/email-send.service";
import { SharedFilesList } from "@/components/crm/EmailAttachments";
import { MailboxCard } from "./MailboxSettings";
import { TemplateEditor } from "./TemplateEditor";

export const metadata = { title: "Email" };

/** Admin settings for outreach email: the template behind "Generate email", the mailbox and shared files. */
export default async function EmailTemplatePage() {
  const user = await requireUser("settings.manage");
  const [template, sharedFiles, sender] = await Promise.all([getEmailTemplate(), listSharedFiles(), loadSender(user)]);
  const mailer = mailerInfo();

  return (
    <>
      <div className="mb-6">
        <Link className="text-sm text-slate-500 hover:text-slate-800" href="/settings">← Settings</Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Outreach email</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          The email your team gets when they click <strong className="font-medium text-slate-700">Generate email</strong> on a lead. They can still edit it before sending.
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <TemplateEditor initial={template} placeholders={EMAIL_PLACEHOLDERS} sender={sender} fromAddress={mailer.configured ? mailer.address : ""} />
        </div>
        <aside className="grid min-w-0 gap-5 md:grid-cols-2 xl:sticky xl:top-4 xl:grid-cols-1">
          <MailboxCard mailer={mailer} />
          <Card title="Shared files" icon="upload">
            <p className="mb-3 text-sm text-slate-500">Files anyone can attach when sending, so nobody has to upload the brochure again.</p>
            <SharedFilesList files={sharedFiles} canManage heading={false} />
          </Card>
        </aside>
      </div>
    </>
  );
}
