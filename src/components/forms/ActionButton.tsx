"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button, type ButtonStyle } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Form } from "./Form";
import type { FieldConfig, FormAction } from "./types";

/**
 * A button that opens a dialog with a form (or a simple confirmation when there are no fields)
 * and calls an API. Every action in the app (status, assign, follow-up, convert...) uses this.
 * `autoOpenKey` opens it automatically when the URL has ?action=<key> (used for "next step" flows).
 */
export function ActionButton({
  label,
  title,
  fields = [],
  action,
  confirmText,
  autoOpenKey,
  columns,
  ...style
}: ButtonStyle & {
  label: string;
  title?: string;
  fields?: FieldConfig[];
  action: FormAction;
  confirmText?: string;
  autoOpenKey?: string;
  columns?: 1 | 2;
}) {
  const [open, setOpen] = useState(false);
  const params = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    if (autoOpenKey && params.get("action") === autoOpenKey) setOpen(true);
  }, [autoOpenKey, params]);

  const close = () => {
    setOpen(false);
    // Drop only the auto-open params so the rest of the view (filters, week...) stays.
    if (autoOpenKey && params.get("action") === autoOpenKey) {
      const next = new URLSearchParams(params);
      ["action", "date", "time"].forEach((k) => next.delete(k));
      router.replace(`${window.location.pathname}${next.size ? `?${next}` : ""}`);
    }
  };

  return (
    <>
      <Button {...style} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} onClose={close} title={title ?? label}>
        {fields.length ? (
          <Form fields={fields} action={action} onSuccess={close} onCancel={close} columns={columns} />
        ) : (
          <Confirm text={confirmText ?? "Are you sure?"} action={action} onDone={close} variant={style.variant} />
        )}
      </Modal>
    </>
  );
}

function Confirm({ text, action, onDone, variant }: { text: string; action: FormAction; onDone: () => void; variant?: ButtonStyle["variant"] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const run = async () => {
    setPending(true);
    try {
      const data = await api<{ redirect?: string } | null>(action.url, { method: action.method ?? "POST", body: action.extra ?? {} });
      if (action.showResult && data) return setResult(data);
      onDone();
      if (data?.redirect || action.redirect) router.push((data?.redirect ?? action.redirect)!);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  if (result) {
    return (
      <div className="space-y-3">
        {Object.entries(result).map(([k, v]) => (
          <p key={k} className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {k.replace(/([A-Z])/g, " $1").toLowerCase()}: <strong className="font-mono select-all">{String(v)}</strong>
          </p>
        ))}
        <p className="text-xs text-slate-500">Copy this now — it won&apos;t be shown again.</p>
        <div className="flex justify-end"><Button onClick={onDone}>Done</Button></div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{text}</p>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button variant={variant === "danger" ? "danger" : "primary"} disabled={pending} onClick={run}>
          {pending ? "Working…" : action.submitLabel ?? "Confirm"}
        </Button>
      </div>
    </div>
  );
}
