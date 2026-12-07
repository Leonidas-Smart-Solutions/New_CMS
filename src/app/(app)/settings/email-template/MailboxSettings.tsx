"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import type { MailerInfo } from "@/lib/mailer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

type Brochure = { filename: string; size: number; updatedAt: string } | null;
type Note = { ok: boolean; text: string } | null;

const notice = (n: Note) => n && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${n.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{n.text}</p>;

/** Shows the company mailbox setup (configured in the server environment) and lets an admin test it. */
export function MailboxCard({ mailer }: { mailer: MailerInfo }) {
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const test = async () => {
    setPending(true);
    setNote(null);
    try {
      const r = await api<{ to: string; savedToSent: boolean; sentFolderError: string | null }>("/api/settings/mailbox", { method: "POST" });
      setNote({ ok: true, text: `✓ Login works. A test email was sent to ${r.to}${r.savedToSent ? " and saved to the Sent folder." : r.sentFolderError ? `, but saving to Sent failed: ${r.sentFolderError}` : "."}` });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setPending(false);
    }
  };

  return (
    <Card title="Sending mailbox" icon="email" actions={mailer.configured && <Button size="sm" variant="secondary" disabled={pending} onClick={test}>{pending ? "Testing…" : "Send test email"}</Button>}>
      {mailer.configured ? (
        <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-slate-500">Address</dt>
          <dd className="font-medium text-slate-900">{mailer.address}</dd>
          <dt className="text-slate-500">Sender name</dt>
          <dd className="text-slate-900">{mailer.fromName || "—"}</dd>
          <dt className="text-slate-500">Bulk pace</dt>
          <dd className="text-slate-900">1 email every {mailer.delaySeconds} s · max {mailer.dailyLimit} a day</dd>
          <dt className="text-slate-500">Sent folder</dt>
          <dd className="text-slate-900">{mailer.saveToSent ? "A copy of each email is saved" : "Left to the mail provider"}</dd>
        </dl>
      ) : (
        <p className="text-sm text-slate-600">
          Not set up — employees can only copy the email. To send from the CRM, add <code>MAIL_USER</code> and <code>MAIL_PASSWORD</code> (the Titan mailbox) to the server environment and restart. See <code>.env.example</code>.
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">The mailbox password is kept in the server settings, not in the CRM database.</p>
      {notice(note)}
    </Card>
  );
}

/** Upload / replace / remove the brochure attached to outreach emails. */
export function BrochureCard({ brochure }: { brochure: Brochure }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const upload = async (file: File) => {
    setPending(true);
    setNote(null);
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("The brochure must be smaller than 4 MB");
      const form = new FormData();
      form.append("file", file);
      await api("/api/settings/email-brochure", { body: form });
      setNote({ ok: true, text: "Brochure saved." });
      router.refresh();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    if (!confirm("Remove the brochure? Emails will go out without an attachment.")) return;
    setPending(true);
    try {
      await api("/api/settings/email-brochure", { method: "DELETE" });
      setNote(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <Card title="Brochure attachment" icon="upload">
      <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg,.ppt,.pptx,.doc,.docx" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      {brochure ? (
        <p className="text-sm text-slate-900">
          <strong>{brochure.filename}</strong> <span className="text-slate-500">· {(brochure.size / 1024 / 1024).toFixed(2)} MB</span>
        </p>
      ) : (
        <p className="text-sm text-slate-500">No brochure yet. When one is uploaded, emails sent from the CRM can attach it.</p>
      )}
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => input.current?.click()}>
          <Icon name="upload" /> {pending ? "Saving…" : brochure ? "Replace" : "Upload"}
        </Button>
        {brochure && <Button size="sm" variant="ghost" disabled={pending} onClick={remove}>Remove</Button>}
      </div>
      <p className="mt-2 text-xs text-slate-500">PDF, image, PowerPoint or Word · up to 4 MB.</p>
      {notice(note)}
    </Card>
  );
}
