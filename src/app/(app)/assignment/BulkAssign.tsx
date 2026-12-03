"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";
import type { Option } from "@/components/forms/types";
import { OptionBadge } from "@/components/ui/Badge";
import { MARKETS, type Market } from "@/lib/constants";

type LeadItem = { _id: string; leadCode: string; companyName: string; contactPerson: string; source: string; createdAt: string; market: Market };

/** Select leads → pick one employee (all to them) or several (shared out evenly) → assign (Application Flows §E2). */
export function BulkAssign({ leads, people }: { leads: LeadItem[]; people: (Option & { openLeads?: number; markets: Market[] })[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [targets, setTargets] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const allSelected = leads.length > 0 && selected.length === leads.length;
  // Markets of the selected leads: someone who works in none of them can't take any.
  const selectedMarkets = new Set(leads.filter((l) => selected.includes(l._id)).map((l) => l.market));
  const fits = (p: { markets: Market[] }) => !selectedMarkets.size || p.markets.some((m) => selectedMarkets.has(m));
  const mixed = selectedMarkets.size > 1;
  const showMarkets = new Set(leads.map((l) => l.market)).size > 1 || people.some((p) => p.markets.length === 1);

  const assign = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await api<{ assigned: number; skipped: string[]; wrongMarket: string[] }>("/api/assignments", { body: { leadIds: selected, toUserIds: targets } });
      const notes = [
        result.skipped.length ? `skipped ${result.skipped.length} closed` : "",
        result.wrongMarket.length ? `left ${result.wrongMarket.length} unassigned because nobody chosen works in their market (${result.wrongMarket.slice(0, 5).join(", ")})` : "",
      ].filter(Boolean);
      setMessage({ ok: !result.wrongMarket.length, text: `Assigned ${result.assigned} lead(s)${notes.length ? `, ${notes.join(", ")}` : ""}.` });
      setSelected([]);
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setPending(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <span className="text-sm text-slate-600">Assign {selected.length} selected to:</span>
        {people.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => setTargets(toggle(targets, p.value))}
            disabled={!fits(p) && !targets.includes(p.value)}
            title={fits(p) ? undefined : `Works on ${MARKETS.label(p.markets[0])} only`}
            className={`rounded-full px-2.5 py-1 text-xs ring-1 disabled:cursor-not-allowed disabled:opacity-40 ${targets.includes(p.value) ? "bg-accent text-snow ring-brand-600" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
          >
            {p.label} · {p.openLeads ?? 0}{showMarkets && p.markets.length === 1 ? ` · ${p.markets[0] === "domestic" ? "Dom" : "Intl"}` : ""}
          </button>
        ))}
        <Button size="sm" disabled={!selected.length || !targets.length || pending} onClick={assign}>
          {targets.length > 1 ? "Distribute equally" : "Assign"}
        </Button>
      </div>
      {mixed && <p className="mx-3 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You picked both domestic and international leads — each lead only goes to the chosen people who work in its market.</p>}
      {message && <p className={`mx-3 mt-3 rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p>}
      {leads.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-slate-500">No unassigned leads. 🎉</p>
      ) : (
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="w-10 px-4 py-2"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : leads.map((l) => l._id))} aria-label="Select all" /></th>
              <th className="px-2 py-2">Lead</th>
              <th className="hidden px-2 py-2 sm:table-cell">Source</th>
              <th className="hidden px-2 py-2 sm:table-cell">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leads.map((l) => (
              <tr key={l._id} className="hover:bg-slate-50">
                <td className="px-4 py-2"><input type="checkbox" checked={selected.includes(l._id)} onChange={() => setSelected(toggle(selected, l._id))} aria-label={`Select ${l.companyName}`} /></td>
                <td className="px-2 py-2">
                  <Link className="link" href={`/leads/${l._id}`}>{l.companyName}</Link>
                  <span className="block text-xs text-slate-500">{l.leadCode} · {l.contactPerson}</span>
                  {showMarkets && <span className="mt-0.5 inline-block"><OptionBadge of={MARKETS} value={l.market} /></span>}
                </td>
                <td className="hidden px-2 py-2 sm:table-cell">{l.source}</td>
                <td className="hidden px-2 py-2 text-slate-500 sm:table-cell">{new Date(l.createdAt).toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
