"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";
import { Field } from "./Field";
import { isVisible, validateField, validateForm } from "./validate";
import type { FieldConfig, FormAction } from "./types";

type Values = Record<string, unknown>;

const initialValues = (fields: FieldConfig[]): Values =>
  Object.fromEntries(fields.map((f) => [f.name, f.defaultValue ?? (f.type === "multiselect" ? [] : f.type === "checkbox" ? false : "")]));

export { isVisible };

/** Turns form state into the JSON body: hidden fields dropped, datetimes → ISO, arrays where asked. */
function toBody(fields: FieldConfig[], values: Values) {
  const body: Values = {};
  for (const f of fields) {
    if (!isVisible(f, values)) continue;
    let v = values[f.name];
    if (f.type === "datetime" && typeof v === "string" && v) v = new Date(v).toISOString();
    if (f.asArray) v = v ? [v] : [];
    body[f.name] = v;
  }
  return body;
}

/**
 * One form component for the whole app: renders fields from config, sends JSON to the API,
 * shows server validation messages next to each field, then redirects or refreshes.
 */
export function Form({
  fields,
  action,
  onSuccess,
  onCancel,
  columns = 1,
}: {
  fields: FieldConfig[];
  action: FormAction;
  onSuccess?: (data: unknown) => void;
  onCancel?: () => void;
  columns?: 1 | 2;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(fields));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const set = (name: string, value: unknown) => {
    const next = { ...values, [name]: value };
    setValues(next);
    // Once a field has shown an error, re-check it (and fields that compare against it) as the user types.
    setErrors((e) => {
      const updated = { ...e };
      for (const f of fields) {
        const related = f.name === name || f.sameAs?.field === name || f.after?.field === name || f.requiredWhen?.field === name;
        if (related && e[f.name]) updated[f.name] = validateField(f, next[f.name], next) ?? "";
      }
      return updated;
    });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateForm(fields, values);
    if (Object.keys(invalid).length) {
      setErrors(invalid);
      setMessage(Object.keys(invalid).length === 1 ? Object.values(invalid)[0] : "Please fix the highlighted fields.");
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      const data = await api<Record<string, unknown> | null>(action.url, {
        method: action.method ?? "POST",
        body: { ...toBody(fields, values), ...action.extra },
      });
      if (action.showResult && data) return setResult(data);
      onSuccess?.(data);
      const target = (data?.redirect as string) ?? action.redirect?.replace("{id}", String(data?._id ?? ""));
      if (target) router.push(target);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields ?? {});
        setMessage(err.message);
      } else {
        setMessage("Could not reach the server. Check your connection.");
      }
    } finally {
      setPending(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-3">
        {Object.entries(result).map(([k, v]) => (
          <p key={k} className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {k.replace(/([A-Z])/g, " $1").toLowerCase()}: <strong className="font-mono">{String(v)}</strong>
          </p>
        ))}
        <p className="text-xs text-slate-500">Copy this now — it won&apos;t be shown again.</p>
        <Button onClick={() => (onSuccess?.(result), router.refresh())}>Done</Button>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
      <div className={`grid gap-4 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {fields.filter((f) => isVisible(f, values)).map((f) => (
          <div key={f.name} className={f.wide || f.type === "textarea" ? "sm:col-span-2" : ""}>
            <Field field={f} value={values[f.name]} error={errors[f.name]} onChange={(v) => set(f.name, v)} />
          </div>
        ))}
      </div>
      {message && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{message}</p>}
      <div className={`flex gap-2 ${action.block ? "pt-2" : "justify-end"}`}>
        {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={pending} className={action.block ? "w-full py-2.5" : ""}>{pending ? "Saving…" : action.submitLabel ?? "Save"}</Button>
      </div>
    </form>
  );
}
