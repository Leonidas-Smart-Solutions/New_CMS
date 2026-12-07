"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/client-api";
import { DATA_SCOPES, MARKETS, TONES, type DataScope, type Market, type Tone } from "@/lib/constants";
import {
  ASSIGNABLE_PERMISSIONS,
  PERMISSION_GROUPS,
  REQUIRES,
  scopeRank,
  withPrerequisites,
  withoutDependents,
  type Permission,
} from "@/lib/permissions";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export type RoleDraft = {
  name: string;
  description: string;
  tone: Tone;
  scope: DataScope;
  requiresTeam: boolean;
  /** "" = not locked; otherwise everyone with the role works on this market only. */
  market: Market | "";
  permissions: Permission[];
};

const SCOPE_HELP: Record<DataScope, string> = {
  all: "Every lead, client, appointment and employee record.",
  team: "Records of anyone in their team, plus their own.",
  own: "Only records assigned to or created by them.",
};

const SWATCH: Record<Tone, string> = {
  gray: "bg-slate-400",
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-rose-500",
  purple: "bg-purple-500",
  indigo: "bg-indigo-500",
  teal: "bg-teal-500",
};

const LABELS = new Map<string, string>(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label] as [string, string])));

/**
 * Create / edit a role: name, colour, data scope and a grouped permission checklist.
 * Permissions the editor doesn't have themselves are shown but can't be ticked (the server enforces it too).
 */
export function RoleEditor({ id, initial, actor }: { id?: string; initial: RoleDraft; actor: { permissions: string[]; scope: DataScope; markets?: Market[] } }) {
  const actorMarkets = actor.markets ?? MARKETS.values;
  const router = useRouter();
  const [draft, setDraft] = useState<RoleDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = useMemo(() => new Set<string>(draft.permissions), [draft.permissions]);
  const grantable = (p: string) => ASSIGNABLE_PERMISSIONS.has(p) || actor.permissions.includes(p);
  const set = <K extends keyof RoleDraft>(key: K, value: RoleDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
  };

  const toggle = (p: Permission, on: boolean) =>
    set("permissions", on ? withPrerequisites([...draft.permissions, p]) : withoutDependents(draft.permissions, p));

  const toggleGroup = (items: readonly { key: Permission }[], on: boolean) => {
    const keys = items.map((i) => i.key).filter(grantable);
    let next: Permission[] = draft.permissions;
    if (on) next = withPrerequisites([...next, ...keys]);
    else for (const k of keys) next = withoutDependents(next, k);
    set("permissions", next);
  };

  function validate() {
    const e: Record<string, string> = {};
    const name = draft.name.trim();
    if (!name) e.name = "Role name is required";
    else if (name.length < 2) e.name = "Use at least 2 characters";
    else if (name.length > 50) e.name = "Keep it under 50 characters";
    else if (!/\p{L}/u.test(name)) e.name = "Use letters in the name";
    if (draft.description.length > 200) e.description = "Keep it under 200 characters";
    if (!draft.permissions.length) e.permissions = "Tick at least one permission";
    return e;
  }

  async function save() {
    const invalid = validate();
    if (Object.values(invalid).some(Boolean)) {
      setErrors(invalid);
      setMessage(Object.keys(invalid).length === 1 ? Object.values(invalid)[0] : "Please fix the highlighted fields.");
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      await api(id ? `/api/roles/${id}` : "/api/roles", { method: id ? "PATCH" : "POST", body: { ...draft, name: draft.name.trim(), description: draft.description.trim() } });
      router.push("/roles");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields ?? {});
        setMessage(err.message);
      } else setMessage("Could not reach the server. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5 pb-24">
      <Card title="Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Role name <span className="text-rose-500">*</span></span>
            <input className={`input ${errors.name ? "input-error" : ""}`} value={draft.name} maxLength={50} aria-invalid={!!errors.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Team Lead" />
            {errors.name && <span className="mt-1 block text-xs text-rose-600">{errors.name}</span>}
          </label>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Badge colour</span>
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              {TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => set("tone", t)}
                  aria-label={t}
                  aria-pressed={draft.tone === t}
                  className={`h-7 w-7 rounded-full ${SWATCH[t]} ring-offset-2 transition ${draft.tone === t ? "ring-2 ring-slate-900" : "opacity-70 hover:opacity-100"}`}
                />
              ))}
              <span className="ml-1"><Badge tone={draft.tone} dot>{draft.name.trim() || "Preview"}</Badge></span>
            </div>
          </div>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium text-slate-700">Description</span>
            <textarea className={`input ${errors.description ? "input-error" : ""}`} rows={2} maxLength={200} value={draft.description} onChange={(e) => set("description", e.target.value)} placeholder="What does this person do?" />
            {errors.description && <span className="mt-1 block text-xs text-rose-600">{errors.description}</span>}
          </label>
        </div>
      </Card>

      <Card title="Whose records can they see?">
        <div className="grid gap-3 sm:grid-cols-3">
          {DATA_SCOPES.list.map((s) => {
            const allowed = scopeRank(s.value) <= scopeRank(actor.scope);
            return (
              <label
                key={s.value}
                className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 transition ${draft.scope === s.value ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500" : "border-slate-200 hover:border-slate-300"} ${allowed ? "" : "cursor-not-allowed opacity-50"}`}
              >
                <input type="radio" name="scope" className="mt-0.5" checked={draft.scope === s.value} disabled={!allowed} onChange={() => set("scope", s.value)} />
                <span>
                  <span className="block text-sm font-medium text-slate-800">{s.label}</span>
                  <span className="block text-xs text-slate-500">{SCOPE_HELP[s.value]}</span>
                </span>
              </label>
            );
          })}
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300" checked={draft.requiresTeam} onChange={(e) => set("requiresTeam", e.target.checked)} />
          <span>
            Employees with this role must belong to a team
            <span className="block text-xs text-slate-500">Turn on for roles with “Their team” scope or team-based work (e.g. BDR, Telecaller).</span>
          </span>
        </label>
        <div className="mt-4 grid gap-1 text-sm sm:max-w-md">
          <label htmlFor="role-market" className="font-medium text-slate-700">Market</label>
          <select id="role-market" className="input" value={draft.market} onChange={(e) => set("market", e.target.value as Market | "")}>
            {actorMarkets.length === 2 && <option value="">Any — set per employee (Works on)</option>}
            {MARKETS.list.filter((m) => actorMarkets.includes(m.value)).map((m) => (
              <option key={m.value} value={m.value}>{m.label} only — everyone with this role</option>
            ))}
          </select>
          <span className="text-xs text-slate-500">
            Lock the role to one market, e.g. an International Admin who manages everything international and sees nothing domestic.
          </span>
        </div>
      </Card>

      {errors.permissions && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.permissions}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        {PERMISSION_GROUPS.map((g) => {
          const keys = g.items.map((i) => i.key);
          const on = keys.filter((k) => selected.has(k)).length;
          const groupHelp = "help" in g ? g.help : undefined;
          return (
            <Card
              key={g.key}
              title={<span>{g.label} <span className="ml-1 font-normal text-slate-400">{on}/{keys.length}</span></span>}
              actions={
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => toggleGroup(g.items, true)}>All</Button>
                  <Button size="sm" variant="ghost" onClick={() => toggleGroup(g.items, false)}>None</Button>
                </div>
              }
            >
              {groupHelp && <p className="-mt-1 mb-3 text-xs text-slate-500">{groupHelp}</p>}
              <ul className="space-y-2.5">
                {g.items.map((p) => {
                  const can = grantable(p.key);
                  const need = REQUIRES[p.key as Permission];
                  const help = "help" in p ? p.help : undefined;
                  return (
                    <li key={p.key}>
                      <label className={`flex items-start gap-2.5 text-sm ${can ? "cursor-pointer text-slate-700" : "cursor-not-allowed text-slate-400"}`} title={can ? undefined : "You don't have this permission, so you can't give it"}>
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                          checked={selected.has(p.key)}
                          disabled={!can}
                          onChange={(e) => toggle(p.key, e.target.checked)}
                        />
                        <span>
                          {p.label}
                          {(help || need) && (
                            <span className="block text-xs text-slate-500">
                              {help}
                              {help && need ? " · " : ""}
                              {need && <>Needs “{LABELS.get(need)}”</>}
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64 lg:in-data-[sidebar=collapsed]:left-[76px]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-3">
          {message && <p className="mr-auto text-sm text-red-700" role="alert">{message}</p>}
          <span className="text-xs text-slate-500">{draft.permissions.length} permission{draft.permissions.length === 1 ? "" : "s"} selected</span>
          <ButtonLink variant="secondary" href="/roles">Cancel</ButtonLink>
          <Button onClick={save} disabled={pending}>{pending ? "Saving…" : id ? "Save changes" : "Create role"}</Button>
        </div>
      </div>
    </div>
  );
}
