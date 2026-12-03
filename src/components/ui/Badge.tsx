import type { Tone } from "@/lib/constants";

const TONES: Record<Tone, { badge: string; dot: string }> = {
  gray: { badge: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
  blue: { badge: "bg-blue-50 text-blue-700 ring-blue-200", dot: "bg-blue-500" },
  green: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  amber: { badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  red: { badge: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
  purple: { badge: "bg-purple-50 text-purple-700 ring-purple-200", dot: "bg-purple-500" },
  indigo: { badge: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  teal: { badge: "bg-teal-50 text-teal-700 ring-teal-200", dot: "bg-teal-500" },
};

export function Badge({ tone = "gray", dot = false, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${TONES[tone].badge}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${TONES[tone].dot}`} />}
      {children}
    </span>
  );
}

/** Badge for any constants list: <OptionBadge of={LEAD_STATUSES} value={lead.status} /> — status badges get a dot. */
export function OptionBadge({ of, value }: { of: { label: (v?: string) => string; tone: (v?: string) => Tone }; value?: string | null }) {
  if (!value) return null;
  return <Badge tone={of.tone(value)} dot>{of.label(value)}</Badge>;
}
