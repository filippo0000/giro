// Identificativo con contatto, come chiedono le regole d'uso di OpenStreetMap (Nominatim) e Wikimedia.
export const UA = 'GiroApp/1.0 (+https://github.com/filippo0000/giro)';

export const uid = (n = 8) => {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
};

/** minuscole, senza accenti e punteggiatura */
export function norm(s: string): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const STOP = new Set(('the and for with from at in on of a an to by is ' +
  'il lo la i gli le un uno una di da del dello della dei degli delle al allo alla ai agli alle nel nello nella con per su tra fra e ed o').split(' '));

export function tokens(s: string): string[] {
  return norm(s).split(' ').filter((t) => t.length > 1 && !STOP.has(t));
}

export function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const A = new Set(a), B = new Set(b);
  let i = 0;
  for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

/** due titoli indicano la stessa cosa? */
export function sameThing(a: string, b: string): boolean {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (Math.min(na.length, nb.length) >= 10 && (na.includes(nb) || nb.includes(na))) return true;
  return jaccard(tokens(a), tokens(b)) >= 0.72;
}

/** quanta parte delle parole di `needle` compare in `text` (0..1) */
export function coverage(needle: string, text: string): number {
  const t = tokens(needle);
  if (!t.length) return 0;
  const hay = ' ' + norm(text) + ' ';
  return t.filter((x) => hay.includes(' ' + x + ' ') || (x.length >= 5 && hay.includes(x))).length / t.length;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Video TikTok: utente, id e data (l'id contiene i secondi Unix nei 32 bit alti). */
export function tiktokInfo(url: string): { id: string; user: string; ts: number } | null {
  const m = /tiktok\.com\/@([\w.\-]+)\/video\/(\d{15,22})/.exec(url || '');
  if (!m) return null;
  let ts = 0;
  try { ts = Number(BigInt(m[2]) >> 32n) * 1000; } catch { /* id non valido */ }
  return { id: m[2], user: m[1], ts };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** Post/reel Instagram: codice e data (il codice è l'id in base64; i bit alti sono millisecondi). */
export function instaInfo(url: string): { code: string; type: 'p' | 'reel'; ts: number } | null {
  const m = /instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w\-]{5,})/.exec(url || '');
  if (!m) return null;
  const code = m[2];
  let ts = 0;
  try {
    let id = 0n;
    for (const ch of code.slice(0, 11)) { const v = B64.indexOf(ch); if (v < 0) throw 0; id = id * 64n + BigInt(v); }
    const t = Number((id >> 23n) + 1314220021721n);
    if (t > 1325376000000 && t < Date.now() + 86400000) ts = t;
  } catch { /* senza data */ }
  return { code, type: m[1] === 'p' ? 'p' : 'reel', ts };
}

/** data di oggi (YYYY-MM-DD) nel fuso della città */
export function todayIn(tz: string, d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = domenica … 6 = sabato */
export const weekday = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay();

export function weekendOf(day: string): [string, string] {
  const w = weekday(day);
  if (w === 0) return [day, day];
  if (w === 6) return [day, addDays(day, 1)];
  return [addDays(day, 6 - w), addDays(day, 7 - w)];
}

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function hostName(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const NICE: Record<string, string> = {
  'timeout.com': 'Time Out', 'londonist.com': 'Londonist', 'designmynight.com': 'DesignMyNight', 'secretldn.com': 'Secret London',
  'visitlondon.com': 'Visit London', 'theguardian.com': 'The Guardian', 'standard.co.uk': 'The Standard', 'milanosegreta.co': 'Milano Segreta',
  'yesmilano.it': 'YesMilano', 'milanotoday.it': 'MilanoToday', 'zero.eu': 'Zero', 'artribune.com': 'Artribune', 'exibart.com': 'Exibart',
  'firenzetoday.it': 'FirenzeToday', 'arezzonotizie.it': 'ArezzoNotizie', 'arezzo24.net': 'Arezzo24', 'retevaldarno.it': 'Rete Valdarno',
  'solosagre.it': 'SoloSagre', 'sienanews.it': 'SienaNews', 'lanazione.it': 'La Nazione', 'intoscana.it': 'intoscana', 'visittuscany.com': 'Visit Tuscany',
  'tiktok.com': 'TikTok', 'instagram.com': 'Instagram', 'wikipedia.org': 'Wikipedia',
  'vam.ac.uk': 'V&A', 'tate.org.uk': 'Tate', 'britishmuseum.org': 'British Museum', 'nationalgallery.org.uk': 'National Gallery', 'npg.org.uk': 'National Portrait Gallery',
  'barbican.org.uk': 'Barbican', 'designmuseum.org': 'Design Museum', 'royalacademy.org.uk': 'Royal Academy', 'southbankcentre.co.uk': 'Southbank Centre', 'bl.uk': 'British Library',
  'courtauld.ac.uk': 'The Courtauld', 'sciencemuseum.org.uk': 'Science Museum', 'nhm.ac.uk': 'Natural History Museum', 'ianvisits.co.uk': 'ianVisits', 'apollo-magazine.com': 'Apollo',
  'theartnewspaper.com': 'The Art Newspaper', 'domusweb.it': 'Domus', 'finestresullarte.info': 'Finestre sull\'Arte', 'ilgiornaledellarte.com': 'Il Giornale dell\'Arte',
  'rivistastudio.com': 'Rivista Studio', 'triennale.org': 'Triennale', 'fondazioneprada.org': 'Fondazione Prada', 'pinacotecabrera.org': 'Pinacoteca di Brera', 'uffizi.it': 'Uffizi',
  'palazzostrozzi.org': 'Palazzo Strozzi', 'pirellihangarbicocca.org': 'Pirelli HangarBicocca', 'gazzettinodelchianti.it': 'Gazzettino del Chianti', 'valdarnopost.it': 'Valdarnopost',
};
export function sourceName(url: string): string {
  const h = hostName(url);
  const parts = h.split('.');
  for (let i = 0; i < parts.length - 1; i++) { const k = parts.slice(i).join('.'); if (NICE[k]) return NICE[k]; }
  // toglie il suffisso (anche doppio, come .co.uk) e prende il nome del sito
  const drop = /\.(co|org|ac|gov|com)\.[a-z]{2}$/.test(h) ? 2 : 1;
  const n = parts.slice(0, -drop).pop() || h;
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export function clip(s: string | null | undefined, n: number): string {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}

export async function getJson<T = any>(url: string, init: RequestInit = {}, ms = 9000): Promise<T | null> {
  try {
    const r = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: 'application/json', ...(init.headers || {}) }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}
