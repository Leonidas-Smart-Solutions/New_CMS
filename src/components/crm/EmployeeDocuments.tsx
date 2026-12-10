"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { EMPLOYEE_DOCUMENT_TYPES } from "@/lib/constants";
import { Button, buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

type Doc = { _id: string; category: string; title: string; filename: string; size: number; uploadedBy: string; createdAt: string };

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";
export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });

/** "Documents" on an employee row: lists their documents; HR with documents.manage can upload and delete. */
export function EmployeeDocuments({ userId, name, canManage }: { userId: string; name: string; canManage: boolean }) {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/users/${userId}/documents`;

  const load = async () => {
    try {
      setDocs(await api<Doc[]>(base));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const show = () => {
    setOpen(true);
    setError(null);
    setDocs(null);
    load();
  };

  const upload = async () => {
    if (!file || !category) return;
    if (file.size > MAX_BYTES) return setError("The file must be 10 MB or smaller");
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("title", title);
      await api(base, { body: form });
      setFile(null);
      setTitle("");
      setCategory("");
      if (input.current) input.current.value = "";
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc: Doc) => {
    if (!confirm(`Delete “${doc.title || doc.filename}”? This can't be undone.`)) return;
    setError(null);
    try {
      await api(`${base}/${doc._id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <Button size="sm" variant="ghost" onClick={show}>Documents</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Documents · ${name}`} wide>
        <div className="space-y-5">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {canManage && (
            <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
              <div>
                <label htmlFor="doc-category" className="mb-1 block text-xs font-medium text-slate-600">Document type</label>
                <select id="doc-category" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Choose…</option>
                  {EMPLOYEE_DOCUMENT_TYPES.list.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="doc-title" className="mb-1 block text-xs font-medium text-slate-600">Title <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="doc-title" className="input" value={title} maxLength={120} placeholder="e.g. Aadhaar — front and back" onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <Button variant="secondary" onClick={() => input.current?.click()}>
                  <Icon name="upload" /> {file ? "Change file" : "Choose file"}
                </Button>
                <Button onClick={upload} disabled={busy || !file || !category}>{busy ? "Uploading…" : "Upload"}</Button>
              </div>
              <p className="text-xs text-slate-500 sm:col-span-3">
                {file ? <><strong className="text-slate-700">{file.name}</strong> · {fileSize(file.size)}. </> : null}
                PDF, image, Word or Excel · up to 10 MB. Stored privately; every view and download is logged.
              </p>
            </div>
          )}

          {!docs && !error && <p className="py-10 text-center text-sm text-slate-500">Loading…</p>}
          {docs && docs.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No documents yet.</p>}
          {docs && docs.length > 0 && <DocumentTable docs={docs} base={base} onDelete={canManage ? remove : undefined} />}
        </div>
      </Modal>
    </>
  );
}

/** Table of documents with Open / Download (and Delete for HR). Also used on the Profile page. */
export function DocumentTable({ docs, base, onDelete }: { docs: Doc[]; base: string; onDelete?: (doc: Doc) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2">Document</th>
            <th className="px-3 py-2">File</th>
            <th className="px-3 py-2">Added</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {docs.map((d) => (
            <tr key={d._id}>
              <td className="px-3 py-2">
                <span className="font-medium text-slate-900">{d.title || EMPLOYEE_DOCUMENT_TYPES.label(d.category)}</span>
                {d.title && <span className="block text-xs text-slate-500">{EMPLOYEE_DOCUMENT_TYPES.label(d.category)}</span>}
              </td>
              <td className="px-3 py-2 text-slate-600">
                {d.filename} <span className="text-xs text-slate-400">· {fileSize(d.size)}</span>
              </td>
              <td className="px-3 py-2 text-slate-600">
                {fmtDate(d.createdAt)}
                {d.uploadedBy && <span className="block text-xs text-slate-400">by {d.uploadedBy}</span>}
              </td>
              <td className="px-3 py-2">
                <div className="flex justify-end gap-1.5">
                  <a className={buttonClass({ size: "sm", variant: "secondary" })} href={`${base}/${d._id}`} target="_blank" rel="noreferrer noopener">
                    <Icon name="eye" /> Open
                  </a>
                  <a className={buttonClass({ size: "sm", variant: "secondary" })} href={`${base}/${d._id}?download=1`}>
                    <Icon name="download" /> Download
                  </a>
                  {onDelete && <Button size="sm" variant="ghost" onClick={() => onDelete(d)}>Delete</Button>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
