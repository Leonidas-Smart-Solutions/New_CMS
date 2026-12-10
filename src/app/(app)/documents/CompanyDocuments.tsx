"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { COMPANY_DOCUMENT_TYPES, DOCUMENT_AUDIENCES } from "@/lib/constants";
import { OptionBadge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { fileSize, fmtDate } from "@/components/crm/EmployeeDocuments";

type Doc = {
  _id: string;
  category: string;
  title: string;
  description: string;
  audience: string;
  filename: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
};

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";

/** The company documents table with search and a type filter; HR (companyDocs.manage) can remove documents. */
export function CompanyDocuments({ docs, canManage }: { docs: Doc[]; canManage: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return docs.filter(
      (d) =>
        (!category || d.category === category) &&
        (!needle || `${d.title} ${d.description} ${d.filename}`.toLowerCase().includes(needle)),
    );
  }, [docs, q, category]);

  const remove = async (doc: Doc) => {
    if (!confirm(`Remove “${doc.title}” for everyone? This can't be undone.`)) return;
    setError(null);
    try {
      await api(`/api/documents/${doc._id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!docs.length) {
    return (
      <p className="px-5 py-8 text-center text-sm text-slate-500">
        {canManage ? "No company documents yet. Use “Upload document” to share policies, the handbook, holiday lists or forms." : "HR hasn't shared any documents yet."}
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-3">
        <input className="input max-w-xs" placeholder="Search documents…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search documents" />
        <select className="input max-w-[14rem]" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Document type">
          <option value="">All types</option>
          {COMPANY_DOCUMENT_TYPES.list.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>
      {error && <p className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">No documents match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Document</th>
                <th className="px-3 py-2">Type</th>
                {canManage && <th className="px-3 py-2">Visible to</th>}
                <th className="px-3 py-2">Added</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((d) => (
                <tr key={d._id}>
                  <td className="px-3 py-2">
                    <span className="font-medium text-slate-900">{d.title}</span>
                    {d.description && <span className="block text-xs text-slate-500">{d.description}</span>}
                    <span className="block text-xs text-slate-400">{d.filename} · {fileSize(d.size)}</span>
                  </td>
                  <td className="px-3 py-2"><OptionBadge of={COMPANY_DOCUMENT_TYPES} value={d.category} /></td>
                  {canManage && <td className="px-3 py-2"><OptionBadge of={DOCUMENT_AUDIENCES} value={d.audience} /></td>}
                  <td className="px-3 py-2 text-slate-600">
                    {fmtDate(d.createdAt)}
                    {d.uploadedBy && <span className="block text-xs text-slate-400">by {d.uploadedBy}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <a className={buttonClass({ size: "sm", variant: "secondary" })} href={`/api/documents/${d._id}`} target="_blank" rel="noreferrer noopener">
                        <Icon name="eye" /> Open
                      </a>
                      <a className={buttonClass({ size: "sm", variant: "secondary" })} href={`/api/documents/${d._id}?download=1`}>
                        <Icon name="download" /> Download
                      </a>
                      {canManage && <Button size="sm" variant="ghost" onClick={() => remove(d)}>Remove</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** "Upload document" button + form for HR. Audience is limited to everyone or one of their own markets. */
export function UploadCompanyDocument({ markets }: { markets: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [audience, setAudience] = useState("all");
  const [notifyAll, setNotifyAll] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const reset = () => {
    setCategory("");
    setTitle("");
    setDescription("");
    setAudience("all");
    setNotifyAll(true);
    setFile(null);
    setError(null);
    if (input.current) input.current.value = "";
  };

  const pick = (f: File | null) => {
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120));
  };

  const upload = async () => {
    if (!file || !category || !title.trim()) return;
    if (file.size > MAX_BYTES) return setError("The file must be 10 MB or smaller");
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("title", title.trim());
      form.append("description", description.trim());
      form.append("audience", audience);
      form.append("notify", notifyAll ? "1" : "0");
      await api("/api/documents", { body: form });
      reset();
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const audiences = DOCUMENT_AUDIENCES.list.filter((a) => a.value === "all" || markets.includes(a.value));

  return (
    <>
      <Button onClick={() => { reset(); setOpen(true); }}>
        <Icon name="upload" /> Upload document
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload company document">
        <div className="space-y-4">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div>
            <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            <Button variant="secondary" onClick={() => input.current?.click()}>
              <Icon name="upload" /> {file ? "Change file" : "Choose file"}
            </Button>
            <p className="mt-1 text-xs text-slate-500">
              {file ? <><strong className="text-slate-700">{file.name}</strong> · {fileSize(file.size)}. </> : null}
              PDF, image, Word or Excel · up to 10 MB.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cdoc-category" className="mb-1 block text-xs font-medium text-slate-600">Document type</label>
              <select id="cdoc-category" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Choose…</option>
                {COMPANY_DOCUMENT_TYPES.list.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="cdoc-audience" className="mb-1 block text-xs font-medium text-slate-600">Visible to</label>
              <select id="cdoc-audience" className="input" value={audience} onChange={(e) => setAudience(e.target.value)}>
                {audiences.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cdoc-title" className="mb-1 block text-xs font-medium text-slate-600">Title</label>
            <input id="cdoc-title" className="input" value={title} maxLength={120} placeholder="e.g. Leave policy 2027" onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="cdoc-description" className="mb-1 block text-xs font-medium text-slate-600">Description <span className="font-normal text-slate-400">(optional)</span></label>
            <textarea id="cdoc-description" className="input" rows={2} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={notifyAll} onChange={(e) => setNotifyAll(e.target.checked)} />
            Notify the employees who can see it
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={upload} disabled={busy || !file || !category || !title.trim()}>{busy ? "Uploading…" : "Upload"}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
