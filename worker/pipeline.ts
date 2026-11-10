// Il motore della bacheca. Due passi:
//  1) SCOPRI: ricerca generica per città -> il modello estrae eventi/posti precisi dai siti locali
//  2) ARRICCHISCI: per ogni scheda cerca video TikTok / post Instagram recenti, posizione sulla mappa, fonti culturali
import type { Env, Item, Link } from './types';
import { KINDS, TAGS } from './types';
import { type City, type Query, cityOf, monthCtx } from './cities';
import { Meter, type Budget, budget, insertItemStmt, rowToItem } from './db';
import { tavily, serper, geocode, wikipedia, wikivoyage, books, tiktokOembed, ogImage, type Hit } from './providers';
import { llmJSON } from './llm';
import { uid, norm, sameThing, coverage, tiktokInfo, instaInfo, todayIn, addDays, isDay, sourceName, clip, hostName, tokens } from './util';

interface Raw {
  title: string; kind: string; world: string; what: string; why: string; tags: string[];
  start_date?: string; end_date?: string; hours?: string; price?: string; free?: boolean;
  venue?: string; address?: string; area?: string; topic?: string; url?: string; source: number; quality: number;
}

const S = { type: 'string' };
const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: S, kind: { type: 'string', enum: [...KINDS] }, world: { type: 'string', enum: ['gente', 'cultura'] },
          what: S, why: S, tags: { type: 'array', items: { type: 'string', enum: [...TAGS] } },
          start_date: S, end_date: S, hours: S, price: S, free: { type: 'boolean' },
          venue: S, address: S, area: S, topic: S, url: S, source: { type: 'integer' }, quality: { type: 'number' },
        },
        // tutti obbligatori (anche vuoti): così il modello è costretto a guardare ogni campo
        required: ['title', 'kind', 'world', 'what', 'why', 'tags', 'start_date', 'end_date', 'hours', 'price', 'free', 'venue', 'address', 'area', 'topic', 'url', 'source', 'quality'],
      },
    },
  },
  required: ['items'],
};

const txt = (s: unknown, n: number) => { const t = clip(typeof s === 'string' ? s : '', n); return t && !/^(n\/?a|null|none|non specificat[oa]|non indicat[oa]|-+)$/i.test(t) ? t : null; };

export async function discover(env: Env, city: City, meter: Meter, extra?: { query: string; like: string }): Promise<string> {
  const db = env.DB;
  const day = todayIn(city.tz);
  const row = await db.prepare('SELECT cursor FROM cities WHERE id=?').bind(city.id).first<{ cursor: number }>();
  const cur = row?.cursor || 0;
  const pool = city.queries(monthCtx(city));
  const qs: Query[] = extra ? [{ q: extra.query, range: 'month' }] : [pool[cur % pool.length], pool[(cur + 1) % pool.length]];

  const hits: Hit[] = [];
  let err = '';
  for (const q of qs) {
    try {
      for (const h of await tavily(env, meter, { query: q.q, range: q.range, max: 6, raw: true })) {
        if (!hits.some((x) => x.url === h.url) && !/tiktok\.com|instagram\.com|facebook\.com|youtube\.com/.test(h.url)) hits.push(h);
      }
    } catch (e) { err = String((e as Error).message); }
  }
  const finish = async (note: string, ok: boolean) => {
    if (!extra) {
      await db.prepare('UPDATE cities SET last_at=?, next_at=?, cursor=?, last_note=? WHERE id=?')
        .bind(Date.now(), Date.now() + (ok ? city.every : 3) * 3600_000, ok ? cur + 2 : cur, clip(note, 300), city.id).run();
    }
    return `${city.name}: ${note}`;
  };
  if (!hits.length) return finish(err || 'la ricerca non ha dato risultati', false);

  let room = 52000;
  const src = hits.map((h, i) => {
    const t = clip(h.raw || h.content, Math.max(400, Math.min(7500, room)));
    room -= t.length;
    return `[${i + 1}] ${h.title} — ${h.url}\n${t}`;
  }).join('\n\n');

  const system = `Sei il redattore di una bacheca personale di cose da fare a ${city.name}${city.car ? ' e dintorni (zona di campagna toscana: contano sagre, cantine, borghi, giornali locali)' : ''}.
Dalle fonti estrai al massimo 12 cose SPECIFICHE e visitabili di persona: eventi, mostre, pop-up, mercati, locali, posti, spettacoli${city.car ? ', sagre, cantine' : ''}.
Regole:
- Scrivi in italiano semplice. Usa solo fatti presenti nelle fonti: non inventare date, orari, prezzi, indirizzi. Se un dato manca lascia il campo vuoto.
- Escludi: elenchi generici, tour a pagamento generici, cose già finite prima di oggi, cose fuori zona, doppioni.
- title: il nome proprio della cosa (non un titolo di articolo).
- what: cos'è, una frase concreta (max 25 parole). why: perché vale la pena, concreto e non pubblicitario (max 25 parole).
- world: "cultura" se riguarda musei, mostre, archivi, biblioteche, libri, storia, teatro, architettura; altrimenti "gente" (locali, cibo, mercati, pop-up, feste, tendenze).
- Cerca un equilibrio tra i due mondi quando le fonti lo permettono.
- Cerca con attenzione nel testo date, orari e prezzi: sono la parte più utile della scheda. start_date / end_date: formato YYYY-MM-DD (per i posti sempre aperti lasciali vuoti; per un evento di un solo giorno metti end_date uguale a start_date; per mostre e festival metti la data di chiusura se c'è). hours: orari in breve. price: prezzo in breve con valuta ("gratis" se gratuito).
- venue: nome del luogo dove si svolge. address: indirizzo se presente. area: quartiere o paese (questo puoi dedurlo dal luogo, se lo conosci con certezza).
- topic: OBBLIGATORIO per mostre, musei, spettacoli e libri: il soggetto culturale da cercare in enciclopedia e in biblioteca (es. "Jan van Eyck", "Bloomsbury Group", "Impero bizantino"). Vuoto solo se non c'è un soggetto.
- url: link specifico della cosa se compare nel testo, altrimenti vuoto. source: numero della fonte [n] da cui l'hai presa.
- quality: da 0 a 1, quanto è notevole, specifica e attuale.${extra ? `\n- Interessano soprattutto cose SIMILI a "${extra.like}".` : ''}`;

  let out: { items: Raw[] };
  try {
    out = await llmJSON<{ items: Raw[] }>(env, meter, { system, messages: [{ role: 'user', text: `Oggi è ${day}.\n\nFONTI:\n${src}` }], schema: EXTRACT_SCHEMA, temperature: 0.2 });
  } catch (e) {
    return finish('errore del modello: ' + String((e as Error).message), false);
  }

  const existing = (await db.prepare('SELECT title FROM items WHERE city=?').bind(city.id).all<{ title: string }>()).results;
  const fresh: Item[] = [];
  const now = Date.now();
  for (const r of out.items || []) {
    const title = txt(r.title, 90);
    const what = txt(r.what, 240);
    if (!title || !what) continue;
    const start = isDay(r.start_date) ? r.start_date : null;
    const end = isDay(r.end_date) ? r.end_date : null;
    if (end ? end < day : !!start && start < addDays(day, -30)) continue; // già finito
    if (existing.some((e) => sameThing(e.title, title)) || fresh.some((e) => sameThing(e.title, title))) continue;
    const h = hits[(Number(r.source) || 1) - 1] || hits[0];
    const url = typeof r.url === 'string' && /^https?:\/\//.test(r.url) ? r.url : null;
    const price = txt(r.price, 60);
    fresh.push({
      id: uid(), city: city.id, kind: (KINDS as readonly string[]).includes(r.kind) ? r.kind : 'evento', world: r.world === 'cultura' ? 'cultura' : 'gente',
      title, norm: norm(title), what, why: txt(r.why, 240), tags: (r.tags || []).filter((t) => (TAGS as readonly string[]).includes(t)).slice(0, 5),
      start_date: start, end_date: end, hours: txt(r.hours, 120), price, free: r.free || /grat|free/i.test(price || '') ? 1 : 0,
      venue: txt(r.venue, 90), address: txt(r.address, 140), area: txt(r.area, 50), topic: txt(r.topic, 80), url,
      lat: null, lng: null, image: null, source_url: h.url, source_name: sourceName(h.url),
      quality: Math.max(0, Math.min(1, Number(r.quality) || 0.5)), enrich: 'pending', origin: 'auto', owner: null, created_at: now, updated_at: now,
    });
  }
  if (fresh.length) await db.batch(fresh.map((it) => insertItemStmt(db, it)));
  return finish(`${fresh.length} schede nuove (da ${hits.length} fonti, ${(out.items || []).length} trovate)`, true);
}

const DAY = 86400000;

export async function enrichItem(env: Env, it: Item, meter: Meter, bud: Budget): Promise<string> {
  const city = cityOf(it.city);
  const db = env.DB;
  const mk = (kind: string, url: string, o: Partial<Link> = {}): Link => ({ item_id: it.id, kind, url, title: null, author: null, snippet: null, image: null, ext_id: null, posted_at: null, ...o });
  const about = (text: string) => coverage(it.title, text) >= 0.6 || (!!it.venue && tokens(it.venue).length >= 2 && coverage(it.venue, text) >= 0.99);

  // 1) cosa dice la gente: video TikTok e post Instagram dell'ultimo mese
  let social: Link[] = [];
  const take = (hits: Hit[]) => {
    for (const h of hits) {
      const text = `${h.title} ${h.content}`;
      const tk = tiktokInfo(h.url);
      const ig = tk ? null : instaInfo(h.url);
      if (!tk && !ig) continue;
      const ts = tk ? tk.ts : ig!.ts;
      if (ts && Date.now() - ts > 75 * DAY) continue; // troppo vecchio
      if (!about(text)) continue;
      const url = tk ? `https://www.tiktok.com/@${tk.user}/video/${tk.id}` : `https://www.instagram.com/${ig!.type}/${ig!.code}/`;
      if (social.some((s) => s.url === url)) continue;
      const author = tk ? '@' + tk.user : (/^(.{2,40}?) (?:on|su) Instagram/i.exec(h.title)?.[1] || /instagram\.com\/([\w.]+)\/(?:p|reel)/.exec(h.url)?.[1] || null);
      const cleanTitle = h.title.replace(/\s*[|\-–·] (TikTok|Instagram)$/i, '').replace(/^Instagram$/i, '').trim();
      social.push(mk(tk ? 'tiktok' : 'instagram', url, { title: clip(cleanTitle || h.content, 160), snippet: clip(h.content, 280), author, ext_id: tk ? tk.id : ig!.code, posted_at: ts || null }));
    }
  };
  if (env.TAVILY_API_KEY && bud.tavily > 0) {
    bud.tavily--;
    try { take(await tavily(env, meter, { query: `${it.title} ${city.word}`, range: 'month', domains: ['tiktok.com', 'instagram.com'], max: 10 })); } catch { /* si riprova al prossimo giro */ }
  }
  if (!social.some((s) => s.kind === 'tiktok') && env.SERPER_API_KEY && bud.serper > 0 && it.quality >= 0.7) {
    bud.serper--;
    try { take(await serper(env, meter, `tiktok ${it.title} ${city.word}`, city.lang)); } catch { /* riserva non disponibile */ }
  }
  if (social.length > 1) { // il modello scarta vlog generici e contenuti fuori tema
    try {
      const r = await llmJSON<{ keep: number[] }>(env, meter, {
        system: 'Ti do una cosa da fare e alcuni contenuti social. Tieni solo quelli che parlano davvero e in modo specifico di quella cosa. Scarta vlog generici, elenchi in cui è citata di passaggio, contenuti su altro o su un\'altra città. Rispondi con gli indici da tenere.',
        messages: [{ role: 'user', text: `COSA: ${it.title} — ${it.what} (${city.name})\n\nCONTENUTI:\n${social.map((c, i) => `[${i}] ${c.kind} ${c.author || ''}: ${c.title || ''} ${c.snippet || ''}`).join('\n')}` }],
        schema: { type: 'object', properties: { keep: { type: 'array', items: { type: 'integer' } } }, required: ['keep'] }, temperature: 0, maxTokens: 400,
      });
      if (Array.isArray(r.keep)) social = social.filter((_, i) => r.keep.includes(i));
    } catch { /* teniamo il filtro semplice */ }
  }
  social.sort((a, b) => (b.posted_at || 0) - (a.posted_at || 0));
  social = [...social.filter((s) => s.kind === 'tiktok').slice(0, 4), ...social.filter((s) => s.kind === 'instagram').slice(0, 3)];
  // l'anteprima ufficiale di TikTok (oEmbed) dà la copertina solo in alcuni paesi: la proviamo sul video più recente
  let thumb: string | null = null;
  const firstTk = social.find((x) => x.kind === 'tiktok');
  if (firstTk) {
    const o = await tiktokOembed(firstTk.url);
    if (o) { firstTk.title = clip(o.title, 200) || firstTk.title; firstTk.image = o.thumb; thumb = o.thumb; }
  }

  // 2) dove si trova
  let pos: { lat: number; lng: number } | null = it.lat != null && it.lng != null ? { lat: it.lat, lng: it.lng } : null;
  let area = it.area;
  if (!pos) {
    const tries = [...new Set([it.venue, it.address, it.title].filter((x): x is string => !!x))].slice(0, 2);
    for (const q of tries) {
      const g = await geocode(q, city);
      if (g) { pos = g; area = area || g.area; break; }
    }
  }

  // 3) il mondo della cultura: enciclopedia, guida, libri
  const culture: Link[] = [];
  const place = it.venue || it.title;
  const wPlace = await wikipedia(place, ['it', 'en'], city.car ? [city.word, 'toscana', 'tuscany'] : [city.word, city.name]);
  if (wPlace) culture.push(mk('wikipedia', wPlace.url, { title: wPlace.title, snippet: wPlace.extract, image: wPlace.image }));
  let wTopic = null;
  if (it.topic && norm(it.topic) !== norm(place)) {
    wTopic = await wikipedia(it.topic);
    if (wTopic && wTopic.url !== wPlace?.url) culture.push(mk('wikipedia', wTopic.url, { title: wTopic.title, snippet: wTopic.extract, image: wTopic.image }));
  }
  const guide = (await wikivoyage(place, 'it', city)) || (city.lang === 'en' ? await wikivoyage(place, 'en', city) : null);
  if (guide) culture.push(mk('guida', guide.url, { title: `Wikivoyage — ${guide.title}`, snippet: guide.snippet }));
  if (it.topic) { // libri solo se c'è un argomento preciso (un artista, un periodo…): sul solo nome del luogo escono titoli a caso
    for (const b of await books(it.topic)) culture.push(mk('libro', b.url, { title: b.title, author: b.author, snippet: b.year ? String(b.year) : null, image: b.image }));
  }

  // 4) immagine della scheda
  let image = it.image;
  if (!image && it.url && !/tiktok|instagram/.test(hostName(it.url))) image = await ogImage(it.url);
  image = image || wPlace?.image || wTopic?.image || thumb || null;

  const all = [...social, ...culture];
  await db.batch([
    ...all.map((l) => db.prepare('INSERT OR IGNORE INTO links(item_id,kind,url,title,author,snippet,image,ext_id,posted_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(l.item_id, l.kind, l.url, l.title, l.author, l.snippet, l.image, l.ext_id, l.posted_at)),
    db.prepare("UPDATE items SET lat=?, lng=?, area=?, image=?, enrich='done', updated_at=? WHERE id=?").bind(pos?.lat ?? null, pos?.lng ?? null, area, image, Date.now(), it.id),
  ]);
  return `${it.title}: ${social.length} social, ${culture.length} cultura, ${pos ? 'sulla mappa' : 'senza posizione'}`;
}

const EN_WORDS: Record<string, string> = {
  evento: 'events', mostra: 'exhibitions', popup: 'pop-ups', mercato: 'markets', locale: 'bars restaurants', posto: 'places', museo: 'museums', spettacolo: 'shows',
  libreria: 'bookshops', esperienza: 'experiences', arte: 'art', moda: 'fashion', fotografia: 'photography', storia: 'history', architettura: 'architecture', musica: 'music',
  teatro: 'theatre', libri: 'books', cibo: 'food', vino: 'wine', caffe: 'coffee', mercati: 'markets', natura: 'nature', panorama: 'views', famiglia: 'family',
  gratis: 'free', natale: 'christmas', artigianato: 'craft', scienza: 'science', insolito: 'unusual', economico: 'cheap', romantico: 'romantic',
};

/** "Altre così": cerca cose simili a una scheda piaciuta. */
async function moreLike(env: Env, meter: Meter, itemId: string): Promise<string> {
  const r = await env.DB.prepare('SELECT * FROM items WHERE id=?').bind(itemId).first();
  if (!r) return 'scheda non trovata';
  const it = rowToItem(r);
  const city = cityOf(it.city);
  const { month, year } = monthCtx(city);
  const words = [it.kind, ...it.tags.slice(0, 3)].map((w) => (city.lang === 'en' ? EN_WORDS[w] || w : w)).join(' ');
  const query = city.lang === 'en' ? `${words} ${city.word} ${month} ${year} like ${it.title}` : `${words} ${city.word} ${month} ${year} simili a ${it.title}`;
  return 'altre così — ' + (await discover(env, city, meter, { query, like: it.title }));
}

/** Un passo di lavoro. Chiamato dal timer (ogni 20 min) e dal pulsante "Aggiorna ora". Resta piccolo per stare nei limiti gratuiti. */
export async function tick(env: Env, o: { city?: string; enrich?: number } = {}): Promise<string[]> {
  const db = env.DB;
  const meter = new Meter();
  const log: string[] = [];
  try {
    const bud = await budget(env);
    if (!o.city) {
      const job = await db.prepare("SELECT id, payload FROM jobs WHERE status='pending' ORDER BY id LIMIT 1").first<{ id: number; payload: string }>();
      if (job) {
        const claim = await db.prepare("UPDATE jobs SET status='done' WHERE id=? AND status='pending'").bind(job.id).run();
        if (claim.meta.changes === 1 && bud.tavily > 0) {
          log.push(await moreLike(env, meter, JSON.parse(job.payload).item_id));
          return log;
        }
      }
    }
    let discovered = false;
    if (bud.tavily >= 2) {
      const due = o.city ? { id: o.city } : await db.prepare('SELECT id FROM cities WHERE next_at<=? ORDER BY next_at LIMIT 1').bind(Date.now()).first<{ id: string }>();
      if (due) { log.push(await discover(env, cityOf(due.id), meter)); bud.tavily -= 2; discovered = true; }
    } else log.push('ricerche di oggi esaurite: riprendo domani');
    if (!discovered || o.city) {
      const n = Math.max(1, Math.min(6, o.enrich ?? 3));
      const sql = `SELECT * FROM items WHERE enrich='pending' ${o.city ? 'AND city=?' : ''} ORDER BY (origin='user') DESC, quality DESC, created_at DESC LIMIT ${n}`;
      const rows = (o.city ? await db.prepare(sql).bind(o.city).all() : await db.prepare(sql).all()).results.map(rowToItem);
      for (const it of rows) {
        try { log.push(await enrichItem(env, it, meter, bud)); }
        catch (e) {
          log.push(`errore su "${it.title}": ${String((e as Error).message)}`);
          await db.prepare("UPDATE items SET enrich='error' WHERE id=?").bind(it.id).run();
        }
      }
      if (!rows.length && !discovered) log.push('niente da fare: tutto aggiornato');
    }
  } finally {
    await meter.flush(db);
  }
  return log;
}
