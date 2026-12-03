"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button, buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

type Email = { to: string; subject: string; body: string; leadCode: string };
type CopyWhat = "all" | "subject" | "body";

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
 * employee's name in a large editor, then copy it (whole, subject or message) or open it in Gmail /
 * the mail app. Copying the message or opening it notes it on the lead's timeline (when the user may edit the lead).
 */
export function EmailGenerator({ leadId, canLog }: { leadId: string; canLog: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<Email | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Which copy button was just used, for the ✓ feedback. */
  const [copied, setCopied] = useState<CopyWhat | null>(null);
  const [logged, setLogged] = useState(false);

  const generate = async () => {
    setOpen(true);
    setError(null);
    setCopied(null);
    setLogged(false);
    setEmail(null);
    try {
      setEmail(await api<Email>(`/api/leads/${leadId}/email`));
    } catch (e) {
      setError((e as Error).message);
    }
  };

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
          {email && (
            <>
              <div className="grid gap-3 text-sm sm:grid-cols-[5rem_1fr_auto] sm:items-center">
                <span className="font-medium text-slate-600">To</span>
                <span className={`sm:col-span-2 ${email.to ? "text-slate-900" : "text-amber-700"}`}>
                  {email.to || "This lead has no email address — add one with Edit, or copy the text."}
                </span>
                <label htmlFor="email-subject" className="font-medium text-slate-600">Subject</label>
                <input id="email-subject" className="input" value={email.subject} maxLength={200} onChange={(e) => setEmail({ ...email, subject: e.target.value })} />
                <Button size="sm" variant="secondary" onClick={() => copy("subject")}>{done("subject", "Copy subject")}</Button>
              </div>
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
                <p className="text-xs text-slate-500">{logged ? "Noted on the lead's timeline." : "Remember to attach the company brochure."}</p>
                <div className="flex flex-wrap gap-2">
                  <a className={buttonClass({ variant: "secondary" })} href={mailtoUrl} onClick={log}>Open in mail app</a>
                  <a className={buttonClass({ variant: "secondary" })} href={gmailUrl} target="_blank" rel="noreferrer noopener" onClick={log}>Open in Gmail</a>
                  <Button onClick={() => copy("all")}>
                    <Icon name="email" /> {done("all", "Copy email")}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
