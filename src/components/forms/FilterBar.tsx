"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import type { Option } from "./types";

export type FilterConfig = {
  name: string;
  label: string;
  type: "search" | "select" | "date";
  options?: Option[];
};

/**
 * Search box + dropdown filters that live in the URL (?q=…&status=…), so filtered views
 * can be bookmarked and shared, and server pages read them directly.
 */
export function FilterBar({ filters }: { filters: FilterConfig[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  const update = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete("page");
    router.replace(`${pathname}?${next}`);
  };

  useEffect(() => {
    const t = setTimeout(() => q !== (params.get("q") ?? "") && update("q", q), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = filters.some((f) => params.get(f.name));

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
      {filters.map((f) =>
        f.type === "search" ? (
          <div key={f.name} className="relative max-w-sm flex-1" style={{ minWidth: 220 }}>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder={f.label} value={q} onChange={(e) => setQ(e.target.value)} aria-label={f.label} />
          </div>
        ) : f.type === "select" ? (
          <select key={f.name} className="input w-auto" value={params.get(f.name) ?? ""} onChange={(e) => update(f.name, e.target.value)} aria-label={f.label}>
            <option value="">{f.label}: All</option>
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <label key={f.name} className="flex items-center gap-1.5 text-xs font-normal text-slate-500">
            {f.label}
            <input type="date" className="input w-auto" value={params.get(f.name) ?? ""} onChange={(e) => update(f.name, e.target.value)} />
          </label>
        ),
      )}
      {active && (
        <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={() => (setQ(""), router.replace(pathname))}>
          <Icon name="close" className="h-3.5 w-3.5" /> Clear filters
        </button>
      )}
    </div>
  );
}

/** Tab links that set one URL param (e.g. ?view=today). */
export function Tabs({ name, tabs }: { name: string; tabs: (Option & { count?: number })[] }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const current = params.get(name) ?? tabs[0]?.value ?? "";
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
      {tabs.map((t) => {
        const next = new URLSearchParams(params);
        if (t.value) next.set(name, t.value);
        else next.delete(name);
        next.delete("page");
        const isActive = current === t.value;
        return (
          <a
            key={t.value}
            href={`${pathname}?${next}`}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition ${isActive ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}
          >
            {t.label}
            {t.count != null && (
              <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${isActive ? "bg-brand-100 text-brand-700" : "bg-slate-100 text-slate-600"}`}>{t.count}</span>
            )}
          </a>
        );
      })}
    </nav>
  );
}
