"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button, buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { EmailAttachments, defaultShared, type Attachment, type SharedFile } from "./EmailAttachments";

type SendInfo = {
  configured: boolean;
  from: string;
  fromName: string;
  sharedFiles: SharedFile[];
  canManageFiles: boolean;
  history: { subject: string; status: string; at: string }[];
};
type Email = { to: string; subject: string; body: string; leadCode: string; send: SendInfo | null };
type CopyWhat = "all" | "subject" | "body";
type SendResult = { sent: true; to: string; savedToSent: boolean; sentFolderError: string | null };

/** Copies text, falling back to a hidden textarea where the Clipboard API isn't available. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

/**
 * "Generate email" on a lead: fills the company's outreach template with the lead's details and the
 * employee's name in a large editor, then send it straight from the company mailbox (when set up and
 * allowed), or copy it (whole, subject or message) / open it in Gmail or the mail app. Sending is
 * logged on the lead's timeline; copying the message or opening it is too (when the user may edit the lead).
 */
export function EmailGenerator({ leadId, canLog }: { leadId: string; canLog: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<Email | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Which copy button was just used, for the ✓ feedback. */
  const [copied, setCopied] = useState<CopyWhat | null>(null);
  const [logged, setLogged] = useState(false);
  const [shared, setShared] = useState<string[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<SendResult | null>(null);

  const generate = async () => {
    setOpen(true);
    setError(null);
    setCopied(null);
    setLogged(false);
    setSent(null);
    setFiles([]);
    setEmail(null);
    try {
      const loaded = await api<Email>(`/api/leads/${leadId}/email`);
      setShared(defaultShared(loaded.send?.sharedFiles ?? []));
      setEmail(loaded);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const send = async () => {
    if (!email || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await api<SendResult>(`/api/leads/${leadId}/email/send`, {
        body: { subject: email.subject, body: email.body, attachmentIds: [...shared, ...files.map((f) => f.id)] },
      });
      setSent(result);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const canSendNow = Boolean(email?.send?.configured && email.to);
  const lastSent = email?.send?.history.find((h) => h.status === "sent");

  const log = async () => {
    if (!canLog || logged || !email) return;
    setLogged(true);
    await api(`/api/leads/${leadId}/email`, { body: { subject: email.subject } }).catch(() => setLogged(false));
    router.refresh();
  };

  const copy = async (what: CopyWhat) => {
    if (!email) return;
    const text = what === "subject" ? email.subject : what === "body" ? email.body : ["Subject: " + email.subject, "", email.body].join("\n");
    await copyText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 2500);
    if (what !== "subject") log();
  };

  const q = (v: string) => encodeURIComponent(v);
  const gmailUrl = email ? `https://mail.google.com/mail/?view=cm&fs=1&to=${q(email.to)}&su=${q(email.subject)}&body=${q(email.body)}` : "#";
  const mailtoUrl = email ? `mailto:${email.to}?subject=${q(email.subject)}&body=${q(email.body)}` : "#";
  const done = (what: CopyWhat, label: string) => (copied === what ? "Copied ✓" : label);

  return (
    <>
      <Button variant="secondary" onClick={generate}>
        <Icon name="email" /> Generate email
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Generated email" wide>
        <div className="space-y-4 p-5 sm:p-6">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {!email && !error && <p className="py-16 text-center text-sm text-slate-500">Preparing the email…</p>}
          {sent && (
            <div className="space-y-3 py-10 text-center">
              <p className="text-lg font-semibold text-emerald-700">✓ Email sent to {sent.to}</p>
              <p className="text-sm text-slate-500">
                {sent.savedToSent ? "A copy is in the company mailbox's Sent folder. " : sent.sentFolderError ? `It was delivered, but the copy couldn't be saved to Sent (${sent.sentFolderError}). ` : ""}
                It&apos;s noted on the lead&apos;s timeline.
              </p>
              <Button variant="secondary" onClick={() => setOpen(false)}>Close</Button>
            </div>
          )}
          {email && !sent && (
            <>
              <div className="grid gap-3 text-sm sm:grid-cols-[5rem_1fr_auto] sm:items-center">
                {email.send?.configured && (
                  <>
                    <span className="font-medium text-slate-600">From</span>
                    <span className="text-slate-900 sm:col-span-2">{email.send.fromName ? `${email.send.fromName} <${email.send.from}>` : email.send.from}</span>
                  </>
                )}
                <span className="font-medium text-slate-600">To</span>
                <span className={`sm:col-span-2 ${email.to ? "text-slate-900" : "text-amber-700"}`}>
                  {email.to || "This lead has no email address — add one with Edit, or copy the text."}
                </span>
                <label htmlFor="email-subject" className="font-medium text-slate-600">Subject</label>
                <input id="email-subject" className="input" value={email.subject} maxLength={200} onChange={(e) => setEmail({ ...email, subject: e.target.value })} />
                <Button size="sm" variant="secondary" onClick={() => copy("subject")}>{done("subject", "Copy subject")}</Button>
              </div>
              {lastSent && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Already emailed from the CRM on {new Date(lastSent.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}: “{lastSent.subject}”
                </p>
              )}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="email-body" className="text-sm font-medium text-slate-600">
                    Message <span className="font-normal text-slate-400">— you can edit it before sending</span>
                  </label>
                  <Button size="sm" variant="secondary" onClick={() => copy("body")}>{done("body", "Copy message")}</Button>
                </div>
                <textarea
                  id="email-body"
                  className="input min-h-[58vh] font-[inherit] text-[15px] leading-relaxed"
                  value={email.body}
                  onChange={(e) => setEmail({ ...email, body: e.target.value })}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                {canSendNow ? (
                  <EmailAttachments
                    shared={email.send?.sharedFiles ?? []}
                    canManageShared={email.send?.canManageFiles ?? false}
                    selectedShared={shared}
                    onSelectedShared={setShared}
                    files={files}
                    onFiles={setFiles}
                    onBusy={setUploading}
                  />
                ) : (
                  <p className="text-xs text-slate-500">
                    {logged
                      ? "Noted on the lead's timeline."
                      : email.send && !email.send.configured
                        ? "Sending from the CRM isn't set up yet — copy the email instead. Remember to attach the brochure and any files."
                        : "Remember to attach the company brochure and any files."}
                  </p>
                )}
                <div className="ml-auto flex flex-wrap justify-end gap-2">
                  <a className={buttonClass({ variant: "secondary" })} href={mailtoUrl} onClick={log}>Open in mail app</a>
                  <a className={buttonClass({ variant: "secondary" })} href={gmailUrl} target="_blank" rel="noreferrer noopener" onClick={log}>Open in Gmail</a>
                  <Button variant={canSendNow ? "secondary" : "primary"} onClick={() => copy("all")}>
                    <Icon name="email" /> {done("all", "Copy email")}
                  </Button>
                  {canSendNow && (
                    <Button onClick={send} disabled={sending || uploading || email.subject.trim().length < 3 || email.body.trim().length < 20}>
                      <Icon name="email" /> {sending ? "Sending…" : "Send now"}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
