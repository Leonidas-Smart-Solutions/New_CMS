"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export type Attachment = { id: string; filename: string; size: number };
export type SharedFile = { id: string; title: string; filename: string; size: number; isDefault: boolean; uploadedBy: string; updatedAt: string };

const MAX_FILES = 8;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_TOTAL = 15 * 1024 * 1024;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip";
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** The shared files ticked by default when an email is opened. */
export const defaultShared = (files: SharedFile[]) => files.filter((f) => f.isDefault).map((f) => f.id);

/**
 * Attachments for an email being written:
 *  - shared files (brochure, price list…) a manager uploaded once — tick the ones to send;
 *  - files picked from the computer for this email only.
 * Every id ends up in `attachmentIds` of the send request.
 */
export function EmailAttachments({ shared, canManageShared, selectedShared, onSelectedShared, files, onFiles, onBusy }: {
  shared: SharedFile[];
  canManageShared: boolean;
  selectedShared: string[];
  onSelectedShared: (ids: string[]) => void;
  files: Attachment[];
  onFiles: (files: Attachment[]) => void;
  /** True while a file is uploading (sending must wait). */
  onBusy?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sharedSize = shared.filter((f) => selectedShared.includes(f.id)).reduce((n, f) => n + f.size, 0);
  const count = selectedShared.length + files.length;

  const add = async (picked: FileList) => {
    setError(null);
    const list = [...picked];
    let current = files;
    if (count + list.length > MAX_FILES) return setError(`Attach at most ${MAX_FILES} files`);
    setUploading(true);
    onBusy?.(true);
    try {
      for (const file of list) {
        if (file.size > MAX_FILE) throw new Error(`${file.name} is larger than 10 MB`);
        if (sharedSize + current.reduce((n, f) => n + f.size, 0) + file.size > MAX_TOTAL) throw new Error("Attachments together must be 15 MB or smaller");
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
    <div className="w-full space-y-3">
      <SharedFilesList
        files={shared}
        canManage={canManageShared}
        selected={selectedShared}
        onSelected={onSelectedShared}
        onBusy={onBusy}
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-600">This email only</span>
          <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.length && add(e.target.files)} />
          <Button size="sm" variant="secondary" disabled={uploading || count >= MAX_FILES} onClick={() => input.current?.click()}>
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
        <p className="text-xs text-slate-400">Up to 10 MB each, {MAX_FILES} files and 15 MB in all.</p>
      </div>
    </div>
  );
}

/**
 * The shared files library. With `onSelected` it's a pick list (tick to attach); with `canManage`
 * managers can also add, rename, set the default and remove files. Used in the send window, on the
 * bulk page and in Settings → Email template (`heading={false}` there, the card has its own title).
 */
export function SharedFilesList({ files: initial, canManage, selected, onSelected, onBusy, heading = true }: {
  files: SharedFile[];
  canManage: boolean;
  selected?: string[];
  onSelected?: (ids: string[]) => void;
  onBusy?: (busy: boolean) => void;
  heading?: boolean;
}) {
  const [files, setFiles] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A picked file waiting for its name before it's uploaded. */
  const [pending, setPending] = useState<{ file: File; title: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const picking = Boolean(onSelected);

  const run = async (work: () => Promise<SharedFile[]>, after?: (list: SharedFile[]) => void) => {
    setBusy(true);
    onBusy?.(true);
    setError(null);
    try {
      const list = await work();
      setFiles(list);
      // Drop ticks on files that are gone.
      if (onSelected && selected) onSelected(selected.filter((id) => list.some((f) => f.id === id)));
      after?.(list);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  };

  const pick = (file: File) => {
    if (input.current) input.current.value = "";
    if (file.size > MAX_FILE) return setError(`${file.name} is larger than 10 MB`);
    setError(null);
    setPending({ file, title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") });
  };
  const upload = async () => {
    if (!pending?.title.trim()) return;
    const form = new FormData();
    form.append("file", pending.file);
    form.append("title", pending.title.trim());
    const before = new Set(files.map((f) => f.id));
    const ok = await run(
      () => api<SharedFile[]>("/api/emails/files", { body: form }),
      // Tick the file just added.
      (list) => onSelected?.([...(selected ?? []), ...list.filter((f) => !before.has(f.id)).map((f) => f.id)]),
    );
    if (ok) setPending(null);
  };
  const rename = async () => {
    if (!editing) return;
    const current = files.find((f) => f.id === editing.id);
    const title = editing.title.trim();
    if (!title || title === current?.title) return setEditing(null);
    if (await run(() => api<SharedFile[]>(`/api/emails/files/${editing.id}`, { method: "PATCH", body: { title } }))) setEditing(null);
  };
  const toggleDefault = (f: SharedFile) => run(() => api<SharedFile[]>(`/api/emails/files/${f.id}`, { method: "PATCH", body: { isDefault: !f.isDefault } }));
  const remove = (f: SharedFile) => {
    if (confirm(`Remove “${f.title}”? People won't be able to attach it any more.`)) run(() => api<SharedFile[]>(`/api/emails/files/${f.id}`, { method: "DELETE" }));
  };
  const tick = (id: string) => onSelected?.(selected?.includes(id) ? selected.filter((x) => x !== id) : [...(selected ?? []), id]);
  const onKey = (e: React.KeyboardEvent, save: () => void, cancel: () => void) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") cancel();
  };

  const addButton = canManage && !pending && (
    <Button size="sm" variant={heading ? "ghost" : "secondary"} disabled={busy} onClick={() => input.current?.click()}>
      <Icon name="upload" /> Add file
    </Button>
  );

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
      {heading && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-600">Shared files</span>
          {addButton}
        </div>
      )}

      {files.length === 0 && !pending && (
        <p className="text-sm text-slate-500">
          {canManage ? "Nothing here yet. Add your brochure or price list once and everyone can attach it." : "None yet. A manager can add the brochure and other common files."}
        </p>
      )}

      {(files.length > 0 || pending) && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {files.map((f) =>
            editing?.id === f.id ? (
              <li key={f.id} className="flex items-center gap-2 px-3 py-2">
                <input
                  className="input py-1"
                  autoFocus
                  value={editing.title}
                  maxLength={80}
                  aria-label="File name"
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  onKeyDown={(e) => onKey(e, rename, () => setEditing(null))}
                />
                <Button size="sm" disabled={busy} onClick={rename}>Save</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              </li>
            ) : (
              <li key={f.id} className="group flex items-center gap-3 px-3 py-2.5 text-sm">
                <label className={`flex min-w-0 flex-1 items-center gap-2.5 ${picking ? "cursor-pointer" : ""}`}>
                  {picking ? (
                    <input type="checkbox" checked={selected?.includes(f.id) ?? false} onChange={() => tick(f.id)} />
                  ) : (
                    <Icon name="file" className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800">{f.title}</span>
                    <span className="block truncate text-xs text-slate-400">
                      {f.filename} · {size(f.size)}
                      {f.isDefault && <span className="text-brand-600"> · attached by default</span>}
                    </span>
                  </span>
                </label>
                {canManage && (
                  <span className="flex shrink-0 gap-0.5 text-xs opacity-70 transition group-hover:opacity-100">
                    <button
                      type="button"
                      className="rounded px-1.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      disabled={busy}
                      title={f.isDefault ? "Stop ticking this file automatically" : "Tick this file automatically on every new email"}
                      onClick={() => toggleDefault(f)}
                    >
                      {f.isDefault ? "Unset default" : "Set default"}
                    </button>
                    <button type="button" className="rounded px-1.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800" disabled={busy} onClick={() => setEditing({ id: f.id, title: f.title })}>
                      Rename
                    </button>
                    <button type="button" className="rounded px-1.5 py-1 text-red-600 hover:bg-red-50" disabled={busy} onClick={() => remove(f)}>
                      Remove
                    </button>
                  </span>
                )}
              </li>
            ),
          )}
          {pending && (
            <li className="space-y-2 bg-slate-50 px-3 py-3">
              <p className="truncate text-xs text-slate-500">
                {pending.file.name} · {size(pending.file.size)}
              </p>
              <div className="flex items-center gap-2">
                <input
                  className="input py-1"
                  autoFocus
                  value={pending.title}
                  maxLength={80}
                  placeholder="Name people will see, e.g. Company brochure"
                  aria-label="Name for this file"
                  onChange={(e) => setPending({ ...pending, title: e.target.value })}
                  onKeyDown={(e) => onKey(e, upload, () => setPending(null))}
                />
                <Button size="sm" disabled={busy || !pending.title.trim()} onClick={upload}>{busy ? "Uploading…" : "Upload"}</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending(null)}>Cancel</Button>
              </div>
            </li>
          )}
        </ul>
      )}

      {!heading && addButton}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
