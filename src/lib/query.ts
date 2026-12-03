import { MAX_PAGE_SIZE, PAGE_SIZE } from "./constants";

export type SearchParams = Record<string, string | string[] | undefined>;

/** First value of a query param. */
export const param = (params: SearchParams, key: string) => {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v) || undefined;
};

/** All values of a query param, accepting both ?a=1&a=2 and ?a=1,2. */
export const paramList = (params: SearchParams, key: string) => {
  const v = params[key];
  if (!v) return [];
  return ([] as string[]).concat(v).flatMap((x) => x.split(",")).filter(Boolean);
};

/** Builds a link that keeps the current query params, with some changed (null removes one). */
export function withParams(basePath: string, params: SearchParams, changes: Record<string, string | null>) {
  const next = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && next.set(k, Array.isArray(v) ? v[0] : v));
  Object.entries(changes).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)));
  const qs = next.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export type ListOptions = { page: number; limit: number; sort: Record<string, 1 | -1> };

/** Deep pages are slow on big collections (skip walks every row) — search or filter instead. */
export const MAX_PAGE = 2000;

/**
 * ?page=2&limit=25&sort=-createdAt → { page, limit, sort }.
 * Only fields in `sortable` can be sorted on (anything else falls back to the default), so nobody can
 * sort on a hidden field or force a slow in-memory sort over an unindexed one. Ties break on _id so
 * paging is stable.
 */
export function listOptions(params: SearchParams, defaultSort = "-createdAt", sortable: readonly string[] = ["createdAt", "updatedAt"]): ListOptions {
  const { page, limit } = pageOptions(params);
  const requested = param(params, "sort") ?? defaultSort;
  const key = sortable.includes(requested.replace(/^-/, "")) ? requested : defaultSort;
  const field = key.replace(/^-/, "");
  const dir = key.startsWith("-") ? -1 : 1;
  return { page, limit, sort: field === "_id" ? { _id: dir } : { [field]: dir, _id: dir } };
}

/** Page/limit for any list (also ones not sorted from the URL: HR registers, notifications…). */
export function pageOptions(params: SearchParams, defaultLimit = PAGE_SIZE) {
  const page = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(param(params, "page"))) || 1));
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(param(params, "limit"))) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export type Paginated<T> = { data: T[]; total: number; page: number; limit: number };

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-insensitive "contains" match over several fields, plus phone digits. */
export function textSearch(q: string | undefined, fields: string[], phoneField?: string) {
  // Long patterns slow every regex comparison; nobody types 100+ characters into a search box.
  const term = q?.trim().slice(0, 100);
  if (!term || term.length < 2) return {};
  const regex = new RegExp(escapeRegex(term), "i");
  const or: Record<string, unknown>[] = fields.map((f) => ({ [f]: regex }));
  // Phone match only when the search looks like a number ("98765", "+91 98765 43210").
  const digits = term.replace(/\D/g, "");
  if (phoneField && digits.length >= 3 && /^[\d\s+()-]+$/.test(term)) or.push({ [phoneField]: new RegExp(escapeRegex(digits)) });
  return { $or: or };
}

/**
 * Pages an already-loaded list. Used for HR registers, which load the whole (bounded) workforce
 * once to compute totals and then show it one page at a time.
 */
export function paginate<T>(items: T[], params: SearchParams, defaultLimit = 50): Paginated<T> {
  const { page, limit, skip } = pageOptions(params, defaultLimit);
  return { data: items.slice(skip, skip + limit), total: items.length, page, limit };
}
