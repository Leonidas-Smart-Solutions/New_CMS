"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

type ImportResult = { added: number; updated: number; errors: { row: number; reason: string }[] };

/** Pick an .xlsx/.csv file → POST it as multipart `file` → show added / updated / row errors. */
export function FileUpload({ url, label = "Import Excel" }: { url: string; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const upload = async (file: File) => {
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      setResult(await api<ImportResult>(url, { body: form }));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => input.current?.click()}>
        <Icon name="upload" /> {pending ? "Importing…" : label}
      </Button>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {result && (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <p className="text-emerald-700">✓ {result.added} added · {result.updated} updated</p>
          {result.errors.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-xs text-red-700">
              {result.errors.slice(0, 10).map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}
              {result.errors.length > 10 && <li>…and {result.errors.length - 10} more</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
