"use client";

import { useEffect, useId, useState } from "react";
import { api } from "@/lib/client-api";
import { Icon } from "@/components/ui/Icon";
import { toLocalInput } from "./definitions";
import { SearchSelect } from "./SearchSelect";
import type { FieldConfig, Option } from "./types";

/** Renders one input of any type with its label, help text and error. */
export function Field({ field, value, error, onChange }: { field: FieldConfig; value: unknown; error?: string; onChange: (v: unknown) => void }) {
  const id = useId();
  const cls = `input ${error ? "input-error" : ""}`;
  const str = value == null ? "" : String(value);
  const a11y = { id, "aria-invalid": !!error, "aria-describedby": error || field.help ? `${id}-hint` : undefined };

  let control: React.ReactNode;
  switch (field.type) {
    case "textarea":
      control = (
        <>
          <textarea {...a11y} rows={field.rows ?? 3} className={cls} value={str} placeholder={field.placeholder} maxLength={field.maxLength} onChange={(e) => onChange(e.target.value)} />
          {field.maxLength && str.length > field.maxLength * 0.8 && (
            <p className="text-right text-[11px] text-slate-400">{str.length} / {field.maxLength}</p>
          )}
        </>
      );
      break;
    case "select":
      control = (
        <select {...a11y} className={cls} value={str} onChange={(e) => onChange(e.target.value)}>
          <option value="">{field.placeholder ?? "Select…"}</option>
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case "multiselect":
      control = <MultiSelect options={field.options ?? []} value={(value as string[]) ?? []} onChange={onChange} />;
      break;
    case "search-select":
      control = <SearchSelect {...a11y} url={field.optionsUrl!} value={str} onChange={onChange} className={cls} placeholder={field.placeholder} />;
      break;
    case "password":
      control = (
        <PasswordInput
          {...a11y}
          className={cls}
          value={str}
          placeholder={field.placeholder}
          autoComplete={field.strongPassword || field.sameAs ? "new-password" : "current-password"}
          onChange={onChange}
        />
      );
      break;
    case "checkbox":
      return (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
          {field.label}
        </label>
      );
    default:
      control = (
        <input
          {...a11y}
          className={cls}
          type={field.type === "datetime" ? "datetime-local" : field.type ?? "text"}
          value={str}
          placeholder={field.placeholder}
          maxLength={field.maxLength}
          min={field.type === "number" ? field.min ?? 0 : undefined}
          max={field.type === "number" ? field.max : undefined}
          step={field.type === "number" ? (field.integer ? 1 : "any") : undefined}
          inputMode={field.type === "number" ? (field.integer ? "numeric" : "decimal") : field.type === "tel" ? "tel" : undefined}
          // Set on focus (not render) so server and browser HTML match; greys out past slots in the picker.
          onFocus={field.future ? (e) => (e.currentTarget.min = toLocalInput(new Date())) : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id}>
        {field.label}
        {field.required && <span className="text-red-500"> *</span>}
      </label>
      {control}
      {field.checkDuplicate && <DuplicateHint field={field.name} value={str} />}
      {error ? (
        <p id={`${id}-hint`} className="flex items-center gap-1 text-xs text-red-600">
          <Icon name="lost" className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      ) : (
        field.help && <p id={`${id}-hint`} className="text-xs text-slate-500">{field.help}</p>
      )}
    </div>
  );
}

/** Password input with a show/hide (eye) toggle. */
function PasswordInput({
  className,
  value,
  placeholder,
  autoComplete,
  onChange,
  ...a11y
}: { id: string; className: string; value: string; placeholder?: string; autoComplete: string; onChange: (v: string) => void; "aria-invalid": boolean; "aria-describedby"?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...a11y}
        type={visible ? "text" : "password"}
        className={`${className} pr-10`}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-700"
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
      >
        <Icon name={visible ? "eyeOff" : "eye"} className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}


function MultiSelect({ options, value, onChange }: { options: Option[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="flex flex-wrap gap-2 rounded-lg border border-slate-300 bg-white p-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => toggle(o.value)}
          className={`rounded-full px-2.5 py-1 text-xs ring-1 ${value.includes(o.value) ? "bg-accent text-snow ring-brand-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Warns while typing when a phone/email already belongs to another lead (Application Flows §D2). */
function DuplicateHint({ field, value }: { field: string; value: string }) {
  const [hint, setHint] = useState<{ message: string; leadId: string | null } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const enough = field === "email" ? value.includes("@") : value.replace(/\D/g, "").length >= 10;
      if (!enough) return setHint(null);
      api<{ message: string; leadId: string | null } | null>("/api/leads/duplicates", { body: { [field]: value } }).then(setHint).catch(() => setHint(null));
    }, 500);
    return () => clearTimeout(t);
  }, [field, value]);
  if (!hint) return null;
  return (
    <p className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
      {hint.message}{" "}
      {hint.leadId && <a className="link" href={`/leads/${hint.leadId}`} target="_blank" rel="noreferrer">Open lead</a>}
    </p>
  );
}
