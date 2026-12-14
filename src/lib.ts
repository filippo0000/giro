import type { Item } from './api';

export const KIND: Record<string, { label: string; icon: string }> = {
  evento: { label: 'Evento', icon: '🎉' }, mostra: { label: 'Mostra', icon: '🖼️' }, popup: { label: 'Pop-up', icon: '✨' },
  mercato: { label: 'Mercato', icon: '🧺' }, locale: { label: 'Locale', icon: '🍽️' }, posto: { label: 'Posto', icon: '📍' },
  museo: { label: 'Museo', icon: '🏛️' }, spettacolo: { label: 'Spettacolo', icon: '🎭' }, sagra: { label: 'Sagra', icon: '🌰' },
  cantina: { label: 'Cantina', icon: '🍷' }, libreria: { label: 'Libreria', icon: '📚' }, esperienza: { label: 'Esperienza', icon: '🧭' },
  galleria: { label: 'Galleria', icon: '🎨' }, lettura: { label: 'Da leggere', icon: '📰' },
};
export const kindOf = (k: string) => KIND[k] || KIND.posto;

const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const d = (s: string) => new Date(s + 'T12:00:00Z');
const diff = (a: string, b: string) => Math.round((d(a).getTime() - d(b).getTime()) / 86400000);

/** Testo breve per "quando": oggi, domani, fino a dom 23 nov, 15–17 nov… */
export function whenText(it: Item, today: string): string | null {
  const s = it.start_date, e = it.end_date;
  if (!s && !e) return null;
  const name = (x: string) => { const n = diff(x, today); return n === 0 ? 'oggi' : n === 1 ? 'domani' : fmtDay.format(d(x)); };
  if (s && (!e || e === s)) return diff(s, today) < 0 ? 'in corso' : name(s);
  if (!s && e) return `fino a ${name(e)}`;
  if (s! <= today) return diff(e!, today) === 0 ? 'ultimo giorno' : `fino a ${name(e!)}`;
  return `${fmtShort.format(d(s!))} – ${fmtShort.format(d(e!))}`;
}

export function endsSoon(it: Item, today: string): boolean {
  const e = it.end_date || it.start_date;
  return !!e && diff(e, today) <= 3 && diff(e, today) >= 0;
}

export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const kmText = (k: number) => (k < 1 ? `${Math.round(k * 100) * 10} m` : `${k.toFixed(k < 10 ? 1 : 0).replace('.', ',')} km`);

export function ago(ts: number | null): string {
  if (!ts) return '';
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days <= 0) return 'oggi';
  if (days === 1) return 'ieri';
  if (days < 7) return `${days} giorni fa`;
  if (days < 14) return 'una settimana fa';
  if (days < 31) return `${Math.floor(days / 7)} settimane fa`;
  return `${Math.floor(days / 30)} mes${days < 60 ? 'e' : 'i'} fa`;
}

export function weatherIcon(code: number): string {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 67) return '🌧️';
  if (code <= 77) return '❄️';
  if (code <= 82) return '🌦️';
  if (code <= 86) return '❄️';
  return '⛈️';
}

export function mapsLink(it: { lat: number | null; lng: number | null; title: string; address?: string | null; area?: string | null; city?: string }): string {
  // Link universale di Google Maps: sul telefono apre l'app (se c'è) con il percorso dalla posizione attuale.
  const q = it.lat != null && it.lng != null ? `${it.lat},${it.lng}` : encodeURIComponent([it.title, it.address || it.area, it.city].filter(Boolean).join(', ')); // senza coordinate: Google lo cerca per nome
  return `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}

/** Condivide un link: menu del telefono se c'è, altrimenti copia negli appunti. */
export async function shareLink(path: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = location.origin + path;
  try {
    if (navigator.share) { await navigator.share({ title, url }); return 'shared'; }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'shared';
  }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch { return 'failed'; }
}

/** Colore di sfondo stabile per le schede senza foto. */
export function tint(seed: string): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 55% 62%), hsl(${(h + 40) % 360} 60% 48%))`;
}

/** Da dove viene la foto di una scheda. Le schede vecchie non hanno il credito salvato: lo ricaviamo dall'indirizzo. */
export function photoCredit(it: { image: string | null; image_credit?: string | null; url: string | null; source_url: string | null; source_name: string | null }): { t: string; u: string } | null {
  if (!it.image) return null;
  if (it.image_credit) { try { const c = JSON.parse(it.image_credit); if (c?.t) return c; } catch { /* sotto */ } }
  let h = '';
  try { h = new URL(it.image).hostname; } catch { return null; }
  if (h.endsWith('wikimedia.org')) {
    const m = /\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(new URL(it.image).pathname);
    return { t: 'Foto: Wikimedia Commons', u: m ? `https://commons.wikimedia.org/wiki/File:${m[1]}` : 'https://commons.wikimedia.org' };
  }
  if (/tiktok/.test(h)) return { t: 'Foto: TikTok', u: '' };
  const page = it.url || it.source_url || '';
  return { t: `Foto: ${it.source_name || h.replace(/^www\./, '')}`, u: page };
}
