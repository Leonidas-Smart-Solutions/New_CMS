import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { mailerInfo } from "@/lib/mailer";
import { can } from "@/lib/permissions";
import { withParams } from "@/lib/query";
import { EMAIL_PLACEHOLDERS, getEmailTemplate } from "@/services/email-template.service";
import { BULK_MAX, bulkEmailCandidates, listSharedFiles } from "@/services/email-send.service";
import { PageHeader } from "@/components/ui/Card";
import { BulkEmail } from "./BulkEmail";

export const metadata = { title: "Bulk email" };

/** Email many leads at once from the company mailbox: the leads come from the Leads page filters. */
export default async function BulkEmailPage({ searchParams }: PageProps<"/leads/email">) {
  const user = await requireUser("leads.bulkEmail");
  const params = await searchParams;
  const [candidates, template, sharedFiles] = await Promise.all([bulkEmailCandidates(user, params), getEmailTemplate(), listSharedFiles()]);
  const mailer = mailerInfo();
  const backHref = withParams("/leads", params, { page: null });

  return (
    <>
      <PageHeader
        title="Bulk email"
        icon="email"
        subtitle={
          <>
            Sends the outreach email to each selected lead from <strong>{mailer.address || "the company mailbox"}</strong>, one at a time with a {mailer.delaySeconds}-second pause.
            Leads come from your filters on the Leads page.
          </>
        }
        actions={<Link className="link text-sm" href={backHref}>← Back to leads</Link>}
      />
      <BulkEmail
        leads={candidates.leads}
        total={candidates.total}
        withoutEmail={candidates.withoutEmail}
        capped={candidates.capped}
        max={BULK_MAX}
        template={{ subject: template.subject, body: template.body }}
        placeholders={EMAIL_PLACEHOLDERS.map((p) => ({ key: p.key, label: p.label }))}
        sharedFiles={sharedFiles}
        canManageFiles={can(user, "emailFiles.manage")}
        mailer={mailer}
        canEditTemplate={can(user, "settings.manage")}
      />
    </>
  );
}
