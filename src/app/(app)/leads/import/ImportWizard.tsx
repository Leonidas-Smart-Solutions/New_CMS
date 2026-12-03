"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client-api";
import { Button, buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { MARKETS, type Market } from "@/lib/constants";

type Row = { row: number; data: Record<string, string>; status: "valid" | "duplicate" | "error"; message?: string };
type Result = { summary: { total: number; valid: number; duplicates: number; errors: number; inserted?: number }; rows: Row[] };

/** Upload → preview (valid / duplicates / errors) → import → result (Application Flows §D3). */
export function ImportWizard({ markets }: { markets: Market[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [market, setMarket] = useState<string>(markets.length === 1 ? markets[0] : "");
  const [preview, setPreview] = useState<Result | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const [tab, setTab] = useState<Row["status"]>("valid");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const send = async (commit: boolean) => {
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("commit", String(commit));
      form.set("market", market);
      const result = await api<Result>("/api/leads/import", { body: form });
      if (commit) setDone(result);
      else setPreview(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };

  const reset = () => (setFile(null), setPreview(null), setDone(null), setError(null));

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
          Imported <strong>{done.summary.inserted}</strong> of {done.summary.total} rows. Skipped {done.summary.duplicates} duplicates and {done.summary.errors} rows with errors.
        </p>
        {done.rows.length > 0 && <RowTable rows={done.rows} />}
        <div className="flex gap-2">
          <Link href="/leads" className={buttonClass()}>Go to leads</Link>
          <Button variant="secondary" onClick={reset}>Import another file</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>
          <a className="link" href="/api/leads/import">Download the template</a> and fill one lead per row.
        </li>
        <li>Upload it (.xlsx or .csv, up to 5,000 rows / 5 MB). Columns with similar names are matched automatically.</li>
        <li>Check the preview, then import the valid rows. Duplicates and rows with errors are skipped.</li>
      </ol>

      <label className="block max-w-sm text-sm">
        <span className="font-medium text-slate-700">Market for rows with an empty Market column</span>
        <select className="input mt-1" value={market} disabled={markets.length === 1} onChange={(e) => (setMarket(e.target.value), setPreview(null))}>
          {markets.length > 1 && <option value="">None — every row must say Domestic or International</option>}
          {MARKETS.list.filter((m) => markets.includes(m.value)).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".xlsx,.csv" onChange={(e) => (setFile(e.target.files?.[0] ?? null), setPreview(null))} className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700" />
        <Button disabled={!file || pending} onClick={() => send(false)}>{pending && !preview ? "Checking…" : "Preview"}</Button>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {preview && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(["valid", "duplicate", "error"] as const).map((s) => {
              const count = s === "valid" ? preview.summary.valid : s === "duplicate" ? preview.summary.duplicates : preview.summary.errors;
              return (
                <button key={s} type="button" onClick={() => setTab(s)} className={`rounded-lg px-3 py-1.5 text-sm ring-1 ${tab === s ? "bg-accent text-snow ring-brand-600" : "bg-white ring-slate-300"}`}>
                  {s === "valid" ? "Valid" : s === "duplicate" ? "Duplicates" : "Errors"} ({count})
                </button>
              );
            })}
          </div>
          <RowTable rows={preview.rows.filter((r) => r.status === tab)} />
          <Button disabled={!preview.summary.valid || pending} onClick={() => send(true)}>
            {pending ? "Importing…" : `Import ${preview.summary.valid} valid rows`}
          </Button>
        </div>
      )}
    </div>
  );
}

function RowTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="text-sm text-slate-500">No rows here.</p>;
  return (
    <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-sm">
        <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
          <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Company</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Result</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.slice(0, 300).map((r) => (
            <tr key={r.row}>
              <td className="px-3 py-1.5 text-slate-500">{r.row}</td>
              <td className="px-3 py-1.5">{r.data.companyName}</td>
              <td className="px-3 py-1.5">{r.data.contactPerson}</td>
              <td className="px-3 py-1.5">{r.data.phone}</td>
              <td className="px-3 py-1.5">{r.status === "valid" ? <Badge tone="green">OK</Badge> : <span className="text-xs text-red-700">{r.message}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
