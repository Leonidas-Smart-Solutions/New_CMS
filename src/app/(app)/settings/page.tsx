import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { SETTING_LISTS, type SettingListKey } from "@/lib/constants";
import { getCompanyProfile, getSettingLists } from "@/services/settings.service";
import { getEmailTemplate } from "@/services/email-template.service";
import { ActionButton } from "@/components/forms/ActionButton";
import { Card, PageHeader } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import { ListEditor } from "./ListEditor";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireUser("settings.manage");
  const [lists, company, email] = await Promise.all([getSettingLists(), getCompanyProfile(), getEmailTemplate()]);
  return (
    <>
      <PageHeader
        title="Settings"
        icon="settings"
        subtitle="Dropdown values used across the CRM. Removing a value doesn't change existing records."
        actions={<Link href="/settings/audit" className={buttonClass({ variant: "secondary" })}>Audit log</Link>}
      />
      <Card
        title="Company profile"
        icon="settings"
        className="mb-5"
        actions={
          <ActionButton
            size="sm"
            variant="secondary"
            label="Edit"
            title="Company profile"
            fields={[
              { name: "name", label: "Company / app name", required: true, maxLength: 40, defaultValue: company.name, help: "Shown at the top of the sidebar, on the login page and in the browser tab" },
              { name: "tagline", label: "Tagline", maxLength: 60, defaultValue: company.tagline, placeholder: "e.g. Sales & HR workspace" },
            ]}
            action={{ url: "/api/settings/company", method: "PUT", submitLabel: "Save" }}
          />
        }
      >
        <p className="text-lg font-semibold text-slate-900">{company.name}</p>
        <p className="text-sm text-slate-500">{company.tagline || "No tagline"}</p>
      </Card>
      <Card
        title="Outreach email template"
        icon="email"
        className="mb-5"
        actions={<Link href="/settings/email-template" className={buttonClass({ variant: "secondary", size: "sm" })}>Edit template</Link>}
      >
        <p className="text-sm text-slate-500">Used by <strong>Generate email</strong> on every lead — filled with the lead&apos;s company and contact and signed by the employee.</p>
        <p className="mt-2 truncate text-sm font-medium text-slate-900">Subject: {email.subject}</p>
        <p className="text-xs text-slate-500">{email.orgName} · {email.orgEmail}</p>
      </Card>
      <div className="grid gap-5 md:grid-cols-2">
        {(Object.keys(SETTING_LISTS) as SettingListKey[]).map((key) => (
          <Card key={key} title={SETTING_LISTS[key].label}>
            <ListEditor settingKey={key} initial={lists[key]} />
          </Card>
        ))}
      </div>
    </>
  );
}
