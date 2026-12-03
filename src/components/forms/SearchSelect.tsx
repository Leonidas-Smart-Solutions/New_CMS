"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import type { Option } from "./types";

/**
 * Searchable picker (used for choosing a lead): type to filter, arrow keys + Enter to pick,
 * and the chosen record is shown as a card with a "Change" button.
 * `url` must return Option[] for ?q= (empty q → most relevant recent records).
 */
export function SearchSelect({ url, value, onChange, className, placeholder, ...a11y }: {
  id: string;
  url: string;
  value: string;
  onChange: (v: string) => void;
  className: string;
  placeholder?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<Option | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = `${a11y.id}-list`;

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = setTimeout(() => {
      api<Option[]>(`${url}${url.includes("?") ? "&" : "?"}q=${encodeURIComponent(q.trim())}`)
        .then((o) => (setOptions(o), setActive(0)))
        .catch(() => setOptions([]))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [q, url, open]);

  // Form reset → clear the chosen card.
  useEffect(() => {
    if (!value) setSelected(null);
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const choose = (o: Option) => {
    setSelected(o);
    onChange(o.value);
    setOpen(false);
    setQ("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submit the form from the search box
      if (open && options[active]) choose(options[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  if (value && selected) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50/60 px-3 py-2.5">
        <Avatar name={selected.label} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{selected.label}</p>
          {selected.description && <p className="truncate text-xs text-slate-500">{selected.description}</p>}
        </div>
        <button type="button" className="link shrink-0 text-sm" onClick={() => (setSelected(null), onChange(""), setOpen(true))}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div ref={box}>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          {...a11y}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          className={`${className} pl-9`}
          placeholder={placeholder ?? "Search by company, contact, phone or lead code…"}
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => (setQ(e.target.value), setOpen(true))}
          onKeyDown={onKeyDown}
        />
      </div>
      {open && (
        <div className="mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5">
          <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {loading ? "Searching…" : q.trim() ? `${options.length} match${options.length === 1 ? "" : "es"}` : "Recently updated open leads"}
          </p>
          <ul id={listId} role="listbox" className="max-h-60 overflow-y-auto p-1">
            {!loading && !options.length && (
              <li className="px-3 py-6 text-center text-sm text-slate-500">
                {q.trim() ? <>No open leads match &ldquo;{q.trim()}&rdquo;.</> : "No open leads yet."}
                <span className="mt-1 block text-xs text-slate-400">Converted and lost leads can&apos;t be picked.</span>
              </li>
            )}
            {options.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => (e.preventDefault(), choose(o))}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-brand-50" : ""}`}
              >
                <Avatar name={o.label} size="xs" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900"><Highlight text={o.label} term={q} /></p>
                  {o.description && <p className="truncate text-xs text-slate-500"><Highlight text={o.description} term={q} /></p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Highlights the part of `text` that matches the search term. */
function Highlight({ text, term }: { text: string; term: string }) {
  const t = term.trim();
  const at = t ? text.toLowerCase().indexOf(t.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded bg-amber-100 px-0.5 text-inherit">{text.slice(at, at + t.length)}</mark>
      {text.slice(at + t.length)}
    </>
  );
}
