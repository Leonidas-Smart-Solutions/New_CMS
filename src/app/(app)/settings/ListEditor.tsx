"use client";

import { useState } from "react";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";

/** Add / remove / reorder the values of one dropdown list. */
export function ListEditor({ settingKey, initial }: { settingKey: string; initial: string[] }) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);

  const add = () => {
    const v = draft.trim();
    if (v && !values.includes(v)) setValues([...values, v]);
    setDraft("");
  };
  const move = (i: number, dir: -1 | 1) => {
    const next = [...values];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setValues(next);
  };
  const save = async () => {
    try {
      await api(`/api/settings/${settingKey}`, { method: "PUT", body: { values } });
      setSaved(values);
      setStatus({ ok: true, text: "Saved" });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {values.map((v, i) => (
          <li key={v} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
            <span>{v}</span>
            <span className="flex gap-1 text-slate-400">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="px-1 hover:text-slate-700 disabled:opacity-30" aria-label="Move up">↑</button>
              <button type="button" disabled={i === values.length - 1} onClick={() => move(i, 1)} className="px-1 hover:text-slate-700 disabled:opacity-30" aria-label="Move down">↓</button>
              <button type="button" onClick={() => setValues(values.filter((x) => x !== v))} className="px-1 hover:text-red-600" aria-label={`Remove ${v}`}>✕</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className="input" placeholder="Add a value" maxLength={100} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
        <Button variant="secondary" onClick={add}>Add</Button>
      </div>
      <div className="flex items-center gap-3">
        <Button disabled={!dirty} onClick={save}>Save</Button>
        {status && <span className={`text-sm ${status.ok ? "text-emerald-700" : "text-red-600"}`}>{status.text}</span>}
      </div>
    </div>
  );
}
