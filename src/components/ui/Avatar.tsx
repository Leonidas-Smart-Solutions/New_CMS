const COLORS = ["bg-indigo-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-sky-500", "bg-violet-500", "bg-teal-500", "bg-orange-500"];
const SIZES = { xs: "h-6 w-6 text-[10px]", sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg" } as const;

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

/** Same name → same color, so people are easy to recognise across lists. */
const colorOf = (name: string) => COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({ name, size = "sm" }: { name: string; size?: keyof typeof SIZES }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-snow ${colorOf(name)} ${SIZES[size]}`} title={name}>
      {initials(name)}
    </span>
  );
}

/** Avatar + name, for "Assigned to"-style table cells. */
export function Person({ name, sub, empty = "Unassigned" }: { name?: string | null; sub?: React.ReactNode; empty?: string }) {
  if (!name) return <span className="text-slate-400">{empty}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar name={name} size="xs" />
      <span className="min-w-0">
        <span className="block truncate">{name}</span>
        {sub && <span className="block text-xs text-slate-500">{sub}</span>}
      </span>
    </span>
  );
}
