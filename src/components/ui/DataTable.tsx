import Link from "next/link";
import { EmptyState } from "./Card";
import { Icon, type IconName } from "./Icon";

function PageLink({ href, label, icon }: { href?: string; label: string; icon: IconName }) {
  const cls = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white";
  return href ? (
    <Link href={href} aria-label={label} className={`${cls} text-slate-700 hover:bg-slate-50`}><Icon name={icon} /></Link>
  ) : (
    <span aria-hidden className={`${cls} text-slate-300`}><Icon name={icon} /></span>
  );
}

export type ColumnDef<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
};

/**
 * Generic table used by every list page. On phones each row becomes a stacked card,
 * so no horizontal scrolling is needed.
 */
export function DataTable<T extends { _id: string }>({
  rows,
  columns,
  empty = "Nothing to show yet.",
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  empty?: React.ReactNode;
}) {
  if (!rows.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="hidden border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
          <tr>
            {columns.map((c) => (
              <th key={c.header} className={`px-5 py-3 ${c.className ?? ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row._id} className="block px-5 py-3 transition-colors hover:bg-brand-50/40 md:table-row md:p-0">
              {columns.map((c) => (
                <td key={c.header} className={`flex gap-3 py-0.5 align-middle md:table-cell md:px-5 md:py-3.5 ${c.className ?? ""}`}>
                  <span className="w-28 shrink-0 text-xs text-slate-500 md:hidden">{c.header}</span>
                  <span className="min-w-0">{c.cell(row)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Previous / next links that keep the current filters. */
export function Pagination({ total, page, limit, params, basePath }: {
  total: number;
  page: number;
  limit: number;
  params: Record<string, string | string[] | undefined>;
  basePath: string;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const href = (p: number) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && k !== "page" && search.set(k, String(v)));
    search.set("page", String(p));
    return `${basePath}?${search}`;
  };
  const from = total ? (page - 1) * limit + 1 : 0;
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
      <span>
        Showing <b className="font-medium text-slate-900">{from}–{Math.min(page * limit, total)}</b> of <b className="font-medium text-slate-900">{total}</b>
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <PageLink href={page > 1 ? href(page - 1) : undefined} label="Previous page" icon="prev" />
          <span className="text-xs text-slate-500">Page {page} of {pages}</span>
          <PageLink href={page < pages ? href(page + 1) : undefined} label="Next page" icon="next" />
        </div>
      )}
    </div>
  );
}
