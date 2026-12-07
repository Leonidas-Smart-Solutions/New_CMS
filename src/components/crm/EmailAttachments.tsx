"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export type Attachment = { id: string; filename: string; size: number };

const MAX_FILES = 5;
const MAX_FILE = 4 * 1024 * 1024;
const MAX_TOTAL = 10 * 1024 * 1024;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip";
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * Attachments for an email being written: the saved company brochure (a checkbox, when one is
 * uploaded in Settings) plus files picked from the computer. Each file uploads as soon as it's
 * picked; the email then refers to it by id.
 */
export function EmailAttachments({ brochure, attachBrochure, onAttachBrochure, files, onFiles, onBusy }: {
  brochure: string | null;
  attachBrochure: boolean;
  onAttachBrochure: (v: boolean) => void;
  files: Attachment[];
  onFiles: (files: Attachment[]) => void;
  /** True while a file is uploading (sending must wait). */
  onBusy?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (picked: FileList) => {
    setError(null);
    const list = [...picked];
    let current = files;
    if (current.length + list.length > MAX_FILES) return setError(`Attach at most ${MAX_FILES} files`);
    setUploading(true);
    onBusy?.(true);
    try {
      for (const file of list) {
        if (file.size > MAX_FILE) throw new Error(`${file.name} is larger than 4 MB`);
        if (current.reduce((n, f) => n + f.size, 0) + file.size > MAX_TOTAL) throw new Error("Attachments together must be under 10 MB");
        const form = new FormData();
        form.append("file", file);
        const uploaded = await api<Attachment>("/api/emails/attachments", { body: form });
        current = [...current, uploaded];
        onFiles(current);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      onBusy?.(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
        {brochure && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={attachBrochure} onChange={(e) => onAttachBrochure(e.target.checked)} />
            Attach brochure <span className="text-slate-400">({brochure})</span>
          </label>
        )}
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.length && add(e.target.files)} />
        <Button size="sm" variant="secondary" disabled={uploading || files.length >= MAX_FILES} onClick={() => input.current?.click()}>
          <Icon name="upload" /> {uploading ? "Uploading…" : "Attach file"}
        </Button>
      </div>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs text-slate-700">
              {f.filename} <span className="text-slate-400">{size(f.size)}</span>
              <button type="button" className="rounded-full px-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900" aria-label={`Remove ${f.filename}`} onClick={() => onFiles(files.filter((x) => x.id !== f.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
      <p className="text-xs text-slate-400">PDF, image, Office, CSV, TXT or ZIP · up to 4 MB each, {MAX_FILES} files, 10 MB in all.</p>
    </div>
  );
}
