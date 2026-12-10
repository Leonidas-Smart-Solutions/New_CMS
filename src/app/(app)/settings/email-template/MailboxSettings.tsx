"use client";

import { useState } from "react";
import { api } from "@/lib/client-api";
import type { MailerInfo } from "@/lib/mailer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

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
    <Card title="Sending mailbox" icon="email">
      {mailer.configured ? (
        <div className="space-y-4 text-sm">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Set up
            </p>
            <p className="mt-1 break-all font-medium text-slate-900">{mailer.address}</p>
            {mailer.fromName && <p className="text-slate-500">Sent as “{mailer.fromName}”</p>}
          </div>
          <ul className="space-y-1.5 border-t border-slate-100 pt-3 text-slate-600">
            <li>Bulk: one email every {mailer.delaySeconds} s, up to {mailer.dailyLimit} a day</li>
            <li>{mailer.saveToSent ? "A copy of every email goes to the Sent folder" : "Sent copies are left to the mail provider"}</li>
          </ul>
          <Button variant="secondary" className="w-full" disabled={pending} onClick={test}>
            {pending ? "Sending test…" : "Send a test email"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          Not set up yet, so employees can only copy the email. Add <code>MAIL_USER</code> and <code>MAIL_PASSWORD</code> to the server settings and restart. The password stays on the server, never in the CRM database.
        </p>
      )}
      {notice(note)}
    </Card>
  );
}

