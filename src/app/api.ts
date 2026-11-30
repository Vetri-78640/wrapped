// Calls to the app's own API. Every call carries the Cloudflare Access session
// cookie automatically; a 401 means the invite sign-in is needed.

export class SignInNeeded extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, credentials: 'same-origin' });
  const body = await res.json().catch(() => null);
  if (res.status === 401) throw new SignInNeeded(body?.error ?? 'Sign in to continue.');
  if (!res.ok) throw new Error(body?.error ?? `The server answered ${res.status}. Try again.`);
  return body as T;
}

export const api = {
  years: () => call<{ email: string; years: { year: number; updatedAt: number }[]; shares: { token: string; year: number }[] }>('/api/years'),
  year: (y: number, plays = false) => call<{ report: unknown; media: unknown; plays?: string | null }>(`/api/years/${y}${plays ? '?plays=1' : ''}`),
  save: (y: number, body: unknown) => call<{ saved: boolean }>(`/api/years/${y}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteYear: (y: number) => call(`/api/years/${y}`, { method: 'DELETE' }),
  deleteAll: () => call('/api/years', { method: 'DELETE' }),
  lookup: (items: unknown[], opts: { store?: unknown[]; cacheOnly?: boolean } = {}) =>
    call<{ results: Record<string, unknown>; pending: number }>('/api/lookup', { method: 'POST', body: JSON.stringify({ items, ...opts }) }),
  eras: (report: unknown) => call<{ months: [number, { era: string }][] }>('/api/eras', { method: 'POST', body: JSON.stringify(report) }),
  share: (year: number) => call<{ token: string }>('/api/share', { method: 'POST', body: JSON.stringify({ year }) }),
  unshare: (token: string) => call(`/api/share?token=${encodeURIComponent(token)}`, { method: 'DELETE' }),
  shared: (token: string) => call<{ report: unknown; media: unknown }>(`/api/share/${encodeURIComponent(token)}`),
};
