// Tutte le chiamate al server passano da qui. VITE_API_BASE serve il giorno in cui l'app
// diventa nativa (Capacitor): lì l'indirizzo del server va scritto per intero.
const BASE: string = (import.meta as any).env?.VITE_API_BASE || '';

const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* modalità privata */ } },
};
export const local = store;

function userId(): string {
  let id = store.get('giro.uid');
  if (!id || id.length < 12) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    store.set('giro.uid', id);
  }
  return id;
}

export class ApiError extends Error { constructor(msg: string, public code?: string) { super(msg); } }

async function call<T>(path: string, opt: { method?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + path, {
      method: opt.method || (opt.body ? 'POST' : 'GET'),
      headers: { 'x-user': userId(), 'x-pass': store.get('giro.pass') || '', ...(opt.body ? { 'content-type': 'application/json' } : {}) },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
  } catch {
    throw new ApiError('Sei senza connessione');
  }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.code === 'PASS') { store.set('giro.pass', ''); window.dispatchEvent(new Event('giro-pass')); }
    throw new ApiError(j.error || `Errore ${r.status}`, j.code);
  }
  return j as T;
}

export interface Social { tiktok: number; instagram: number; culture: number; last: number }
export interface Item {
  id: string; city: string; kind: string; world: 'gente' | 'cultura'; title: string; what: string | null; why: string | null; tags: string[];
  start_date: string | null; end_date: string | null; hours: string | null; price: string | null; free: number;
  venue: string | null; address: string | null; area: string | null; topic: string | null; url: string | null;
  lat: number | null; lng: number | null; image: string | null; source_url: string | null; source_name: string | null;
  enrich: string; origin: string; created_at: number;
  mark?: string | null; reason?: string | null; social?: Social;
}
export interface Link { item_id?: string; kind: string; url: string; title: string | null; author: string | null; snippet: string | null; image: string | null; ext_id: string | null; posted_at: number | null }
export interface City { id: string; name: string; lat: number; lng: number; car: boolean }
export interface Config { name: string; pass: boolean; cities: City[] }
export interface Day { day: string; code: number; tmax: number; tmin: number; rain: number | null }
export interface Feed { items: Item[]; weather: Day[]; today: string; updated: number; base: { label: string; lat: number; lng: number } | null }
export interface Stop { item_id?: string; title: string; start: string; end?: string; note?: string; lat?: number; lng?: number; leg?: string }
export interface Plan { title: string; day?: string; stops: Stop[] }
export interface Meta { show?: { id: string; title: string; kind: string; world: string; image: string | null; area: string | null }[]; plan?: Plan; done?: string[]; sources?: { title: string; url: string }[] }
export interface Msg { id?: number; role: 'user' | 'assistant'; content: string; meta?: Meta | null }
export interface Profile { name?: string; home?: string; w: Record<string, number>; facts: string[]; base: Record<string, { label: string; lat: number; lng: number }> }
export interface Status {
  cities: { id: string; name: string; every: number; last_at?: number; next_at?: number; last_note?: string; n?: number }[];
  pending: number; usage: Record<string, { n: number; d: number }>; left: { tavily: number; serper: number; chat: number }; model: string;
  keys: { gemini: boolean; tavily: boolean; serper: boolean };
}

export const api = {
  config: () => call<Config>('/api/config'),
  feed: (city: string, when: string, world: string) => call<Feed>(`/api/feed?city=${city}&when=${when}&world=${world}`),
  item: (id: string) => call<{ item: Item; links: Link[] }>(`/api/items/${id}`),
  social: (id: string) => call<{ done: boolean; links: Link[] }>(`/api/items/${id}/social`, { method: 'POST' }),
  mark: (id: string, state: string) => call<{ ok: boolean; queued: boolean }>(`/api/items/${id}/mark`, { body: { state } }),
  saved: () => call<{ items: Item[] }>('/api/saved'),
  history: () => call<{ messages: Msg[] }>('/api/chat'),
  chat: (message: string, city: string, loc: { lat: number; lng: number } | null) => call<{ reply: string; meta: Meta }>('/api/chat', { body: { message, city, loc } }),
  clearChat: () => call('/api/chat', { method: 'DELETE' }),
  me: () => call<{ profile: Profile }>('/api/me'),
  deleteMe: () => call<{ ok: boolean }>('/api/me', { method: 'DELETE' }),
  saveMe: (b: { name?: string; home?: string; facts?: string[]; resetTastes?: boolean }) => call<{ profile: Profile }>('/api/me', { method: 'PUT', body: b }),
  share: (b: { ids?: string[]; city?: string; title?: string }) => call<{ id: string; path: string }>('/api/share', { body: b }),
  shared: (id: string) => call<{ title: string; items: Item[]; links: Link[] }>(`/api/share/${id}`),
  refresh: (city: string) => call<{ log: string[] }>('/api/refresh', { body: { city } }),
  status: () => call<Status>('/api/status'),
};
