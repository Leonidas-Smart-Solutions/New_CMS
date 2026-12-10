/** Browser-side fetch wrapper for our API: returns `data`, throws ApiError with field messages. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  const res = await fetch(url, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: options.body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? (isForm ? (options.body as FormData) : JSON.stringify(options.body)) : undefined,
  });
  if (res.status === 401 && typeof window !== "undefined" && !url.includes("/auth/")) {
    window.location.href = `/login?expired=1&next=${encodeURIComponent(location.pathname)}`;
  }
  const json = await res.json().catch(() => ({}));
  // A 413 without our JSON comes from the host (Vercel refuses request bodies over 4.5 MB before the app runs).
  const fallback = res.status === 413 ? "This file is too large for the server to accept — try a smaller (or compressed) file" : "Something went wrong";
  if (!res.ok) throw new ApiError(json?.error?.message ?? fallback, res.status, json?.error?.fields);
  return json.data as T;
}
