// Tutti i servizi esterni stanno qui: ricerca (Tavily, Serper), mappa, enciclopedia, libri, meteo.
import type { Env } from './types';
import type { City } from './cities';
import type { Meter } from './db';
import { UA, getJson, norm, tokens, clip } from './util';

export interface Hit { title: string; url: string; content: string; raw?: string }

export async function tavily(env: Env, meter: Meter, p: { query: string; range?: 'day' | 'week' | 'month'; domains?: string[]; max?: number; raw?: boolean }): Promise<Hit[]> {
  if (!env.TAVILY_API_KEY) throw new Error('Manca la chiave Tavily');
  const body: Record<string, unknown> = { query: p.query, topic: 'general', search_depth: 'basic', max_results: p.max ?? 6 };
  if (p.range) body.time_range = p.range;
  if (p.domains?.length) body.include_domains = p.domains;
  if (p.raw) body.include_raw_content = true;
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.TAVILY_API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  meter.add('tavily');
  if (!r.ok) throw new Error(`Tavily ${r.status}: ${clip(await r.text(), 160)}`);
  const j: any = await r.json();
  return (j.results || []).filter((x: any) => x?.url).map((x: any) => ({ title: x.title || '', url: x.url, content: x.content || '', raw: x.raw_content || undefined }));
}

/** Riserva (risultati Google). Il piano gratuito rifiuta "site:", quindi: "tiktok <argomento>" + ultimo mese. */
export async function serper(env: Env, meter: Meter, q: string, lang: 'en' | 'it'): Promise<Hit[]> {
  if (!env.SERPER_API_KEY) return [];
  const r = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.SERPER_API_KEY },
    body: JSON.stringify({ q, num: 10, tbs: 'qdr:m', hl: lang, gl: lang === 'en' ? 'gb' : 'it' }),
    signal: AbortSignal.timeout(15000),
  });
  meter.add('serper');
  if (!r.ok) return [];
  const j: any = await r.json();
  return (j.organic || []).map((x: any) => ({ title: x.title || '', url: x.link, content: x.snippet || '' }));
}

export async function geocode(q: string, city: City): Promise<{ lat: number; lng: number; label: string; area: string | null } | null> {
  const [w, s, e, n] = city.box;
  const a = await getJson<any[]>(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=${city.lang}&bounded=1&viewbox=${w},${n},${e},${s}&q=${encodeURIComponent(q)}`);
  if (a?.[0]) {
    const ad = a[0].address || {};
    const area = ad.suburb || ad.neighbourhood || ad.quarter || ad.village || ad.town || ad.city_district || ad.borough || null;
    return { lat: +a[0].lat, lng: +a[0].lon, label: String(a[0].display_name || q).split(',').slice(0, 2).join(','), area: area ? clip(String(area), 50) : null };
  }
  const b = await getJson<any>(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(q)}&bbox=${w},${s},${e},${n}`);
  const f = b?.features?.[0];
  if (f?.geometry?.coordinates) return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: f.properties?.name || q, area: f.properties?.district || f.properties?.locality || null };
  return null;
}

// Wikipedia, Wikivoyage e Commons accettano poche richieste al minuto da un'app anonima:
// le distanziamo e, se rispondono "troppe richieste" (429), smettiamo per qualche minuto.
let wikiPause = 0;
export const wikiLimited = () => Date.now() < wikiPause;
async function wm<T = any>(url: string): Promise<T | null> {
  if (wikiLimited()) return null;
  await new Promise((r) => setTimeout(r, 400));
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (r.status === 429 || r.status === 503) { wikiPause = Date.now() + 5 * 60000; return null; }
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}

export interface Wiki { title: string; extract: string; url: string; image: string | null }

/** Voce di Wikipedia per un nome; la accetta solo se il titolo corrisponde davvero. */
export async function wikipedia(q: string, langs: ('it' | 'en')[] = ['it', 'en'], near?: string[]): Promise<Wiki | null> {
  const want = tokens(q);
  if (!want.length) return null;
  for (const lang of langs) {
    const j = await wm<any>(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=extracts|pageimages|info&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=900&inprop=url`);
    const p: any = j?.query?.pages && Object.values(j.query.pages)[0];
    if (!p?.title || !p.extract) continue;
    const got = tokens(String(p.title).replace(/\(.*?\)/g, ''));
    const sub = (a: string[], b: string[]) => a.length > 0 && a.every((x) => b.includes(x));
    // per i luoghi (near): la voce deve nominare la città, altrimenti è un omonimo (es. il bar "Cassette" ≠ la musicassetta)
    const here = !near || (near.some((w) => norm(`${p.title} ${p.extract}`).includes(norm(w))) && !near.some((w) => norm(p.title) === norm(w)));
    const ok = here && (sub(got, want) || sub(want, got)) && (Math.min(got.length, want.length) > 1 || (got[0] || '').length >= 5);
    const img: string | null = p.thumbnail?.source || null; // niente loghi o cartine (file .svg): servono foto
    if (ok) return { title: p.title, extract: clip(p.extract, 420), url: p.fullurl, image: img && !/\.svg/i.test(img) ? img : null };
  }
  return null;
}

/** Cosa dice la guida (Wikivoyage) su un posto. */
export async function wikivoyage(name: string, lang: 'it' | 'en', city: City): Promise<{ title: string; snippet: string; url: string } | null> {
  if (tokens(name).length === 0) return null;
  const j = await wm<any>(`https://${lang}.wikivoyage.org/w/api.php?action=query&format=json&list=search&srlimit=3&srprop=snippet&srsearch=${encodeURIComponent(`"${name}" ${city.car ? 'Toscana' : city.word}`)}`);
  // deve essere una pagina della guida su questa città (es. "London/South Kensington"), non un omonimo altrove
  const here = (t: string) => city.car || [city.word, city.name].some((w) => norm(t).includes(norm(w)));
  const generic = (t: string) => [city.word, city.name].some((w) => norm(t) === norm(w)); // la pagina generale della città dice poco sul posto
  const s = (j?.query?.search || []).find((x: any) => x?.snippet && here(String(x.title)) && !generic(String(x.title)));
  if (!s) return null;
  const snippet = String(s.snippet).replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'");
  if (!norm(snippet).includes(norm(name).split(' ')[0])) return null;
  return { title: s.title, snippet: clip(snippet, 260), url: `https://${lang}.wikivoyage.org/wiki/${encodeURIComponent(String(s.title).replace(/ /g, '_'))}` };
}

/** Libri sull'argomento (Open Library): solo titolo, autore e link — mai il testo. */
export async function books(topic: string): Promise<{ title: string; author: string; year: number | null; url: string; image: string | null }[]> {
  const want = tokens(topic);
  if (!want.length) return [];
  const j = await getJson<any>(`https://openlibrary.org/search.json?limit=6&fields=title,author_name,first_publish_year,key,cover_i&q=${encodeURIComponent(topic)}`, {}, 12000);
  const out = [];
  for (const d of j?.docs || []) {
    const t = tokens(d.title || '');
    if (!want.every((x) => t.includes(x)) && !(want.length > 1 && want.filter((x) => t.includes(x)).length >= 2)) continue;
    out.push({ title: d.title, author: (d.author_name || [])[0] || '', year: d.first_publish_year || null, url: `https://openlibrary.org${d.key}`, image: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null });
    if (out.length >= 2) break;
  }
  return out;
}

/** Anteprima ufficiale di un video TikTok (conferma che esiste, dà autore e didascalia). */
export async function tiktokOembed(url: string): Promise<{ title: string; author: string; thumb: string | null } | null> {
  const j = await getJson<any>(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, {}, 7000);
  if (!j?.author_name && !j?.title) return null;
  return { title: j.title || '', author: j.author_name || '', thumb: j.thumbnail_url || null };
}

/** Immagine di anteprima dichiarata dalla pagina (og:image), come fanno le app di messaggi. */
export async function ogImage(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(7000), redirect: 'follow' });
    if (!r.ok || !r.body || !(r.headers.get('content-type') || '').includes('html')) return null;
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let html = '';
    while (html.length < 250000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += dec.decode(value, { stream: true });
      if (html.includes('</head>')) break;
    }
    reader.cancel().catch(() => {});
    const m = /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i.exec(html);
    return m ? new URL(m[1].replace(/&amp;/g, '&'), url).href : null;
  } catch {
    return null;
  }
}

/** Una foto libera (Wikimedia Commons) scattata a pochi metri dal posto: meglio di una scheda senza immagine. */
export async function commonsPhoto(lat: number, lng: number): Promise<string | null> {
  const j = await wm<any>(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=geosearch&ggscoord=${lat}%7C${lng}&ggsradius=80&ggslimit=10&ggsnamespace=6&prop=imageinfo&iiprop=url%7Cmime&iiurlwidth=900`);
  const pages: any[] = j?.query?.pages ? Object.values(j.query.pages) : [];
  pages.sort((a, b) => (a.index || 0) - (b.index || 0));
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (ii?.mime === 'image/jpeg' && ii.thumburl && !/map|plan|logo|plaque|sign/i.test(p.title || '')) return ii.thumburl;
  }
  return null;
}

export interface Weather { days: { day: string; code: number; tmax: number; tmin: number; rain: number | null }[] }

export async function weather(db: D1Database, city: City): Promise<Weather | null> {
  const { kvGet, kvSet } = await import('./db');
  const k = 'meteo:' + city.id;
  const hit = await kvGet<Weather>(db, k);
  if (hit) return hit;
  const j = await getJson<any>(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=${encodeURIComponent(city.tz)}&forecast_days=7`);
  if (!j?.daily?.time) return null;
  const w: Weather = { days: j.daily.time.map((day: string, i: number) => ({ day, code: j.daily.weather_code[i], tmax: Math.round(j.daily.temperature_2m_max[i]), tmin: Math.round(j.daily.temperature_2m_min[i]), rain: j.daily.precipitation_probability_max?.[i] ?? null })) };
  await kvSet(db, k, w, 3 * 3600);
  return w;
}

export function weatherWord(code: number): string {
  if (code === 0) return 'sereno';
  if (code <= 2) return 'poco nuvoloso';
  if (code === 3) return 'coperto';
  if (code <= 48) return 'nebbia';
  if (code <= 57) return 'pioviggine';
  if (code <= 67) return 'pioggia';
  if (code <= 77) return 'neve';
  if (code <= 82) return 'rovesci';
  if (code <= 86) return 'neve';
  return 'temporale';
}
