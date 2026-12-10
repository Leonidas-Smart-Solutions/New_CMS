"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import type { MailerInfo } from "@/lib/mailer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { EmailAttachments, defaultShared, type Attachment, type SharedFile } from "@/components/crm/EmailAttachments";

type Lead = { _id: string; leadCode: string; companyName: string; contactPerson: string; email: string; status: string; lastEmailedAt: string | null; inQueue: boolean };
type Counts = { queued: number; sending: number; sent: number; failed: number; cancelled: number };
type Batch = { batch: string; subject: string; createdAt: string; counts: Counts };
type Queue = { configured: boolean; waiting: number; sentToday: number; dailyLimit: number; delaySeconds: number; pausedUntil: string | null; pauseReason: string | null; lastError: string | null };
type Overview = { batches: Batch[]; queue: Queue };
type Failure = { to: string; error: string; leadId: string | null; company: string };
type QueueResult = { batch: string | null; queued: number; skipped: { noEmail: number; alreadySent: number; alreadyQueued: number; notFound: number } };

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const minutes = (n: number) => (n < 60 ? `${Math.max(1, Math.round(n))} min` : `${(n / 60).toFixed(1)} h`);

export function BulkEmail({ leads, total, withoutEmail, capped, max, template, placeholders, sharedFiles, canManageFiles, mailer, canEditTemplate }: {
  leads: Lead[];
  total: number;
  withoutEmail: number;
  capped: boolean;
  max: number;
  template: { subject: string; body: string };
  placeholders: { key: string; label: string }[];
  sharedFiles: SharedFile[];
  canManageFiles: boolean;
  mailer: MailerInfo;
  canEditTemplate: boolean;
}) {
  const router = useRouter();
  const [resend, setResend] = useState(false);
  const blocked = useCallback((l: Lead) => l.inQueue || (!resend && Boolean(l.lastEmailedAt)), [resend]);
  const eligible = useMemo(() => leads.filter((l) => !blocked(l)), [leads, blocked]);
  const [selected, setSelected] = useState<string[]>(() => leads.filter((l) => !l.inQueue && !l.lastEmailedAt).map((l) => l._id));
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [shared, setShared] = useState<string[]>(() => defaultShared(sharedFiles));
  const [files, setFiles] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);

  // Selection only ever holds leads that can be emailed right now.
  const chosen = selected.filter((id) => eligible.some((l) => l._id === id));
  const allSelected = eligible.length > 0 && chosen.length === eligible.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const refresh = useCallback(async () => {
    try {
      setOverview(await api<Overview>("/api/emails/queue"));
    } catch {
      /* the next poll retries */
    }
  }, []);

  const active = overview?.batches.some((b) => b.counts.queued + b.counts.sending > 0) ?? false;
  useEffect(() => {
    refresh();
  }, [refresh]);
  // While something is going out, poll: it shows progress and keeps the sending worker moving.
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [active, refresh]);

  const queue = async () => {
    const eta = (chosen.length * (mailer.delaySeconds + 2)) / 60;
    if (!confirm(`Send this email to ${chosen.length} lead${chosen.length === 1 ? "" : "s"} from ${mailer.address}?\n\nThey go out one at a time (about ${minutes(eta)}). Keep this page open to follow progress.`)) return;
    setPending(true);
    setMessage(null);
    try {
      const r = await api<QueueResult>("/api/emails/bulk", { body: { leadIds: chosen, subject, body, attachmentIds: [...shared, ...files.map((f) => f.id)], resend } });
      const skipped = [
        r.skipped.alreadySent && `${r.skipped.alreadySent} already emailed`,
        r.skipped.alreadyQueued && `${r.skipped.alreadyQueued} already in the queue`,
        r.skipped.noEmail && `${r.skipped.noEmail} without an email`,
        r.skipped.notFound && `${r.skipped.notFound} not available`,
      ].filter(Boolean);
      setMessage({ ok: r.queued > 0, text: r.queued ? `Queued ${r.queued} email${r.queued === 1 ? "" : "s"} — sending now.${skipped.length ? ` Skipped ${skipped.join(", ")}.` : ""}` : `Nothing to send${skipped.length ? `: ${skipped.join(", ")}` : ""}.` });
      setSelected([]);
      await refresh();
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setPending(false);
    }
  };

  if (!mailer.configured) {
    return (
      <Card>
        <p className="text-sm text-amber-800">
          Sending from the CRM isn&apos;t set up yet. An admin needs to add the company mailbox to the server settings (<code>MAIL_USER</code>, <code>MAIL_PASSWORD</code> — see <code>.env.example</code>) and restart.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Progress overview={overview} onChange={refresh} />

      <div className="grid gap-5 xl:grid-cols-5">
        <Card
          className="xl:col-span-2"
          padded={false}
          title={`Recipients · ${chosen.length} selected`}
          actions={
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={resend} onChange={(e) => setResend(e.target.checked)} /> Include leads already emailed
            </label>
          }
        >
          <div className="space-y-1 border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            <p>
              {total} matching lead{total === 1 ? "" : "s"} with an email{withoutEmail ? ` · ${withoutEmail} without one (skipped)` : ""}.
            </p>
            {capped && <p className="text-amber-700">Only the newest {max} are listed — narrow the filters on the Leads page to reach the rest.</p>}
          </div>
          {leads.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">No leads with an email address match these filters.</p>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-2">
                      <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : eligible.map((l) => l._id))} aria-label="Select all" />
                    </th>
                    <th className="px-2 py-2">Lead</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((l) => {
                    const off = blocked(l);
                    return (
                      <tr key={l._id} className={off ? "opacity-60" : "hover:bg-slate-50"}>
                        <td className="px-4 py-2 align-top">
                          <input type="checkbox" disabled={off} checked={!off && selected.includes(l._id)} onChange={() => toggle(l._id)} aria-label={`Select ${l.companyName}`} />
                        </td>
                        <td className="px-2 py-2">
                          <Link className="link" href={`/leads/${l._id}`}>{l.companyName}</Link>
                          <span className="block text-xs text-slate-500">{l.contactPerson} · {l.email}</span>
                          {l.inQueue ? (
                            <span className="text-xs text-brand-600">In the send queue</span>
                          ) : (
                            l.lastEmailedAt && <span className="text-xs text-amber-700">Emailed {fmt(l.lastEmailedAt)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="xl:col-span-3" title="Message">
          <div className="space-y-4">
            <div>
              <label htmlFor="bulk-subject" className="mb-1.5 block text-sm font-medium text-slate-600">Subject</label>
              <input id="bulk-subject" className="input" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <div>
              <label htmlFor="bulk-body" className="mb-1.5 block text-sm font-medium text-slate-600">
                Email text <span className="font-normal text-slate-400">— placeholders are filled in for each lead; your name signs it</span>
              </label>
              <textarea id="bulk-body" className="input min-h-[46vh] font-[inherit] text-[15px] leading-relaxed" value={body} maxLength={10_000} onChange={(e) => setBody(e.target.value)} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {placeholders.map((p) => (
                  <code key={p.key} title={p.label} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{`{{${p.key}}}`}</code>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Changes here apply to this send only.{canEditTemplate && <> To change the saved template, use <Link className="link" href="/settings/email-template">Settings → Email template</Link>.</>}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <EmailAttachments shared={sharedFiles} canManageShared={canManageFiles} selectedShared={shared} onSelectedShared={setShared} files={files} onFiles={setFiles} onBusy={setUploading} />
              <Button className="ml-auto" onClick={queue} disabled={pending || uploading || !chosen.length || subject.trim().length < 3 || body.trim().length < 20}>
                <Icon name="email" /> {pending ? "Queuing…" : `Send to ${chosen.length} lead${chosen.length === 1 ? "" : "s"}`}
              </Button>
            </div>
            {message && <p className={`rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Recent bulk sends with live progress, cancel / retry and failure reasons. */
function Progress({ overview, onChange }: { overview: Overview | null; onChange: () => Promise<void> }) {
  const [failures, setFailures] = useState<{ batch: string; rows: Failure[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!overview || (!overview.batches.length && !overview.queue.waiting)) return null;
  const { queue } = overview;

  const act = async (batch: string, action: "cancel" | "retry") => {
    if (action === "cancel" && !confirm("Stop the emails of this batch that haven't gone out yet?")) return;
    setBusy(batch);
    try {
      await api(`/api/emails/batches/${batch}`, { body: { action } });
      await onChange();
    } finally {
      setBusy(null);
    }
  };
  const showFailures = async (batch: string) => {
    if (failures?.batch === batch) return setFailures(null);
    setFailures({ batch, rows: await api<Failure[]>(`/api/emails/batches/${batch}`) });
  };

  return (
    <Card title="Bulk sends" icon="email" actions={<span className="text-xs text-slate-500">{queue.sentToday} of {queue.dailyLimit} sent today{queue.waiting ? ` · ${queue.waiting} waiting` : ""}</span>}>
      {queue.pausedUntil && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Sending is paused until {fmt(queue.pausedUntil)}{queue.pauseReason ? ` — ${queue.pauseReason}` : ""}. It resumes by itself.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {overview.batches.map((b) => {
          const c = b.counts;
          const all = c.queued + c.sending + c.sent + c.failed + c.cancelled;
          const done = c.sent + c.failed + c.cancelled;
          const running = c.queued + c.sending > 0;
          return (
            <li key={b.batch} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{b.subject}</p>
                  <p className="text-xs text-slate-500">
                    {fmt(b.createdAt)} · <span className="text-emerald-700">{c.sent} sent</span>
                    {c.failed > 0 && <> · <button type="button" className="text-red-700 underline" onClick={() => showFailures(b.batch)}>{c.failed} failed</button></>}
                    {c.cancelled > 0 && <> · {c.cancelled} cancelled</>}
                    {running && <> · {c.queued + c.sending} to go{!queue.pausedUntil && ` (≈ ${minutes(((c.queued + c.sending) * (queue.delaySeconds + 2)) / 60)})`}</>}
                  </p>
                </div>
                <div className="flex gap-2">
                  {running && <Button size="sm" variant="secondary" disabled={busy === b.batch} onClick={() => act(b.batch, "cancel")}>Stop</Button>}
                  {!running && c.failed > 0 && <Button size="sm" variant="secondary" disabled={busy === b.batch} onClick={() => act(b.batch, "retry")}>Retry failed</Button>}
                </div>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full ${running ? "bg-accent" : "bg-emerald-500"} transition-all`} style={{ width: `${all ? (done / all) * 100 : 0}%` }} />
              </div>
              {failures?.batch === b.batch && (
                <ul className="mt-2 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                  {failures.rows.map((f, i) => (
                    <li key={i}>
                      {f.leadId ? <Link className="underline" href={`/leads/${f.leadId}`}>{f.company || f.to}</Link> : f.to} ({f.to}): {f.error}
                    </li>
                  ))}
                  {!failures.rows.length && <li>No failures left.</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {overview.batches.some((b) => b.counts.queued + b.counts.sending > 0) && (
        <p className="mt-2 text-xs text-slate-500">Emails keep going out while anyone has the CRM open; keep this page open for the fastest sending.</p>
      )}
    </Card>
  );
}
