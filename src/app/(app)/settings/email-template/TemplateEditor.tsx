"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";

type Template = { subject: string; body: string; orgName: string; orgEmail: string; orgWebsite: string };
type Placeholder = { key: string; label: string };
type Sender = { name: string; email: string; phone?: string | null; designation?: string | null };

/** Fields offered as "insert" buttons, grouped the way people think about them. */
const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Lead", keys: ["companyName", "contactPerson", "designation", "industry", "location"] },
  { title: "Sender", keys: ["senderName", "senderDesignation", "senderEmail", "senderPhone"] },
  { title: "Your company", keys: ["orgName", "orgEmail", "orgWebsite"] },
];
/** Short button labels; the full description from the server is the tooltip. */
const SHORT: Record<string, string> = {
  companyName: "Company",
  contactPerson: "Contact person",
  designation: "Designation",
  industry: "Industry",
  location: "Location",
  senderName: "Name",
  senderDesignation: "Designation",
  senderEmail: "Email",
  senderPhone: "Phone",
  orgName: "Name",
  orgEmail: "Email",
  orgWebsite: "Website",
};

/** A made-up lead so the preview reads like a real email. */
const SAMPLE_LEAD = { companyName: "Sharma Textiles", contactPerson: "Priya Sharma", designation: "Director", industry: "Textiles", location: "Surat" };

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? "").replace(/\n{3,}/g, "\n\n");

/**
 * The outreach template editor: subject and text with one-click fields, a live preview with a sample
 * lead, the company details used in the signature, and a save bar that appears once something changed.
 */
export function TemplateEditor({ initial, placeholders, sender, fromAddress }: {
  initial: Template;
  placeholders: readonly Placeholder[];
  sender: Sender;
  fromAddress: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [t, setT] = useState(initial);
  const [view, setView] = useState<"write" | "preview">("write");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** Where "insert field" goes: the field the cursor was last in. */
  const target = useRef<"subject" | "body">("body");

  const dirty = (Object.keys(t) as (keyof Template)[]).some((k) => t[k] !== saved[k]);
  const labels = useMemo(() => Object.fromEntries(placeholders.map((p) => [p.key, p.label])), [placeholders]);

  // Unknown {{fields}} (usually typos) are blanked when sending, so point them out.
  const unknown = useMemo(() => {
    const found = new Set<string>();
    for (const m of `${t.subject}\n${t.body}`.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) if (!labels[m[1]]) found.add(m[1]);
    return [...found];
  }, [t.subject, t.body, labels]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (key: keyof Template, value: string) => {
    setT((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
    if (errors[key]) setErrors(({ [key]: _, ...rest }) => rest);
  };

  const insert = (key: string) => {
    const token = `{{${key}}}`;
    const field = target.current;
    const el = field === "subject" ? subjectRef.current : bodyRef.current;
    if (view === "preview") setView("write");
    const value = t[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    set(field, value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      const node = field === "subject" ? subjectRef.current : bodyRef.current;
      node?.focus();
      node?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    setErrors({});
    try {
      await api("/api/settings/email-template", { method: "PUT", body: t });
      setSaved(t);
      setMessage({ ok: true, text: "Saved. New emails will use this template." });
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const values: Record<string, string> = {
    ...SAMPLE_LEAD,
    senderName: sender.name,
    senderDesignation: sender.designation ?? "",
    senderEmail: sender.email,
    senderPhone: sender.phone ? `+${sender.phone.replace(/^\+/, "")}` : "",
    orgName: t.orgName,
    orgEmail: t.orgEmail,
    orgWebsite: t.orgWebsite,
  };

  const fieldError = (key: string) => errors[key] && <p className="mt-1 text-xs text-red-600">{errors[key]}</p>;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h2 className="font-semibold text-slate-900">Message</h2>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm" role="tablist">
            {(["write", "preview"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                className={`rounded-md px-3 py-1 font-medium transition ${view === v ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"}`}
                onClick={() => setView(v)}
              >
                {v === "write" ? "Write" : "Preview"}
              </button>
            ))}
          </div>
        </header>

        {view === "write" ? (
          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="tpl-subject" className="mb-1 block text-sm font-medium text-slate-700">Subject</label>
              <input
                id="tpl-subject"
                ref={subjectRef}
                className={`input ${errors.subject ? "input-error" : ""}`}
                value={t.subject}
                maxLength={200}
                onFocus={() => (target.current = "subject")}
                onChange={(e) => set("subject", e.target.value)}
              />
              {fieldError("subject")}
            </div>

            <div>
              <div className="mb-1 flex items-end justify-between gap-2">
                <label htmlFor="tpl-body" className="block text-sm font-medium text-slate-700">Email text</label>
                <span className="text-xs text-slate-400">{t.body.length.toLocaleString("en-IN")} / 10,000</span>
              </div>
              <div className={`overflow-hidden rounded-lg border bg-white focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100 ${errors.body ? "border-red-400" : "border-slate-300"}`}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="text-xs text-slate-500">Insert:</span>
                  {GROUPS.map((g) => (
                    <div key={g.title} className="flex flex-wrap items-center gap-1">
                      <span className="mr-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">{g.title}</span>
                      {g.keys.filter((k) => labels[k]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          title={`${labels[k]} — inserts {{${k}}}`}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700"
                          // Keep the cursor where it is in the field.
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => insert(k)}
                        >
                          {SHORT[k] ?? k}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
                <textarea
                  id="tpl-body"
                  ref={bodyRef}
                  className="block min-h-[26rem] w-full resize-y border-0 bg-transparent px-3 py-3 text-sm leading-6 text-slate-800 focus:outline-none focus:ring-0"
                  value={t.body}
                  maxLength={10_000}
                  onFocus={() => (target.current = "body")}
                  onChange={(e) => set("body", e.target.value)}
                />
              </div>
              {fieldError("body")}
              <p className="mt-1.5 text-xs text-slate-500">
                Fields in <code className="rounded bg-slate-100 px-1">{"{{ }}"}</code> are filled in for each lead when someone clicks Generate email. Click a button above to add one where your cursor is.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-5">
            <div className="rounded-lg border border-slate-200">
              <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-y-1 border-b border-slate-100 px-4 py-3 text-sm">
                <dt className="text-slate-400">From</dt>
                <dd className="truncate text-slate-700">{sender.name} {fromAddress && <span className="text-slate-400">&lt;{fromAddress}&gt;</span>}</dd>
                <dt className="text-slate-400">To</dt>
                <dd className="truncate text-slate-700">{SAMPLE_LEAD.contactPerson} <span className="text-slate-400">· {SAMPLE_LEAD.companyName}</span></dd>
                <dt className="text-slate-400">Subject</dt>
                <dd className="font-medium text-slate-900">{fill(t.subject, values).replace(/\s+/g, " ").trim() || <span className="text-slate-400">(no subject)</span>}</dd>
              </dl>
              <div className="whitespace-pre-wrap break-words px-4 py-4 text-sm leading-6 text-slate-800">{fill(t.body, values).trim()}</div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Shown with a sample lead ({SAMPLE_LEAD.companyName}) and you as the sender. Each employee&apos;s own name and details go in when they send.</p>
          </div>
        )}

        {unknown.length > 0 && (
          <p className="mx-5 mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {unknown.map((k) => `{{${k}}}`).join(", ")} {unknown.length === 1 ? "isn't a field we know" : "aren't fields we know"} and will be left blank. Check the spelling, or use the Insert buttons.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="font-semibold text-slate-900">Company details</h2>
          <p className="text-xs text-slate-500">Used in the signature and wherever the template has the Your company fields.</p>
        </header>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div>
            <label htmlFor="tpl-org" className="mb-1 block text-sm font-medium text-slate-700">Company name</label>
            <input id="tpl-org" className={`input ${errors.orgName ? "input-error" : ""}`} value={t.orgName} maxLength={100} onChange={(e) => set("orgName", e.target.value)} />
            {fieldError("orgName")}
          </div>
          <div>
            <label htmlFor="tpl-email" className="mb-1 block text-sm font-medium text-slate-700">Contact email</label>
            <input id="tpl-email" type="email" className={`input ${errors.orgEmail ? "input-error" : ""}`} value={t.orgEmail} maxLength={200} onChange={(e) => set("orgEmail", e.target.value)} />
            {fieldError("orgEmail")}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="tpl-web" className="mb-1 block text-sm font-medium text-slate-700">
              Website <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input id="tpl-web" type="url" className={`input ${errors.orgWebsite ? "input-error" : ""}`} value={t.orgWebsite} maxLength={300} placeholder="https://" onChange={(e) => set("orgWebsite", e.target.value)} />
            {fieldError("orgWebsite")}
          </div>
        </div>
      </section>

      {(dirty || message) && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg">
          <p className={`text-sm ${message ? (message.ok ? "text-emerald-700" : "text-red-700") : "text-slate-600"}`}>
            {message?.text ?? "You have unsaved changes."}
          </p>
          {dirty && (
            <div className="flex gap-2">
              <Button variant="ghost" disabled={saving} onClick={() => { setT(saved); setErrors({}); setMessage(null); }}>
                Discard
              </Button>
              <Button disabled={saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
