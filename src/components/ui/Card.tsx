import Link from "next/link";
import type { Tone } from "@/lib/constants";
import { Icon, type IconName } from "./Icon";

/** Soft colored chip behind an icon; shared by cards, stats and empty states. */
const ICON_TONES: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-600",
  blue: "bg-blue-50 text-blue-600",
  green: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-rose-50 text-rose-600",
  purple: "bg-purple-50 text-purple-600",
  indigo: "bg-brand-50 text-brand-600",
  teal: "bg-teal-50 text-teal-600",
};

export function IconChip({ name, tone = "indigo", size = "md" }: { name: IconName; tone?: Tone; size?: "sm" | "md" | "lg" }) {
  const box = { sm: "h-7 w-7 rounded-lg", md: "h-9 w-9 rounded-lg", lg: "h-11 w-11 rounded-xl" }[size];
  const icon = { sm: "h-3.5 w-3.5", md: "h-[18px] w-[18px]", lg: "h-5 w-5" }[size];
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${box} ${ICON_TONES[tone]}`}>
      <Icon name={name} className={icon} />
    </span>
  );
}

export function Card({ title, icon, actions, children, className = "", padded = true }: {
  title?: React.ReactNode;
  icon?: IconName;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={`rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_16px_-8px_rgba(15,23,42,0.08)] ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          {title && (
            <h2 className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
              {icon && <IconChip name={icon} size="sm" />}
              {title}
            </h2>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, icon }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; icon?: IconName }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <span className="hidden sm:block"><IconChip name={icon} size="lg" /></span>}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-slate-500">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ children, icon = "inbox" }: { children: React.ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center text-sm text-slate-500">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
        <Icon name={icon} className="h-6 w-6 text-slate-400" />
      </span>
      <div>{children}</div>
    </div>
  );
}

/** Metric tile used on the dashboard (and anywhere a headline number is shown). */
export function StatCard({ label, value, icon, tone = "indigo", href, hint }: {
  label: string;
  value: React.ReactNode;
  icon: IconName;
  tone?: Tone;
  href?: string;
  hint?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <IconChip name={icon} tone={tone} />
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </>
  );
  const cls = "block rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition";
  return href ? (
    <Link href={href} className={`${cls} hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-brand-900/5`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Label/value grid for detail pages. */
export function DetailList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{item.label}</dt>
          <dd className="mt-1 break-words text-sm text-slate-900">{item.value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
