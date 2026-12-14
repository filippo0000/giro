// Il motore della bacheca.
//  1) SCOPRI: per ogni città interroga i CANALI (TikTok, Instagram, riviste, musei, web) e trasforma i risultati in schede.
//     I post TikTok/Instagram sono fonti di scoperta: la scheda nasce dal video e il video resta attaccato alla scheda.
//  2) COMPLETA: posizione sulla mappa, enciclopedia, guida, libri, foto. Gratis, per tutte le schede.
//  3) SOCIAL: altri video/post recenti sulla scheda. Costa una ricerca: si fa da soli per le schede migliori,
//     e a richiesta quando apri una scheda.
import type { Env, Item, Link } from './types';
import { KINDS, TAGS } from './types';
import { type City, type Channel, cityOf, monthCtx } from './cities';
import { Meter, type Budget, budget, insertItemStmt, rowToItem } from './db';
import { tavily, geocode, wikipedia, wikivoyage, books, tiktokOembed, ogImage, commonsPhoto, wikiPhotoCredit, creditJson, wikiLimited, type Hit, type Credit } from './providers';
import { llmJSON } from './llm';
import { uid, norm, sameThing, coverage, tiktokInfo, instaInfo, todayIn, addDays, isDay, sourceName, clip, hostName, tokens } from './util';

interface Raw {
  title: string; kind: string; world: string; what: string; why: string; tags: string[];
  start_date?: string; end_date?: string; hours?: string; price?: string; free?: boolean;
  venue?: string; address?: string; area?: string; topic?: string; url?: string; source: number; quality: number;
}
interface Post { kind: 'tiktok' | 'instagram'; url: string; author: string | null; ext_id: string; ts: number; text: string; title: string }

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

const DAY = 86400000;
const txt = (s: unknown, n: number) => { const t = clip(typeof s === 'string' ? s : '', n); return t && !/^(n\/?a|null|none|non specificat[oa]|non indicat[oa]|-+)$/i.test(t) ? t : null; };

/** Un risultato di ricerca è un video TikTok o un post Instagram recente? */
function postOf(h: Hit): Post | null {
  const tk = tiktokInfo(h.url);
  const ig = tk ? null : instaInfo(h.url);
  if (!tk && !ig) return null;
  const ts = tk ? tk.ts : ig!.ts;
  if (ts && Date.now() - ts > 75 * DAY) return null;
  const title = h.title.replace(/\s*[|\-–·] (TikTok|Instagram)$/i, '').replace(/^Instagram$/i, '').trim();
  const author = tk ? '@' + tk.user : (/^(.{2,40}?) (?:on|su) Instagram/i.exec(h.title)?.[1] || /instagram\.com\/([\w.]+)\/(?:p|reel)/.exec(h.url)?.[1] || null);
  return {
    kind: tk ? 'tiktok' : 'instagram', url: tk ? `https://www.tiktok.com/@${tk.user}/video/${tk.id}` : `https://www.instagram.com/${ig!.type}/${ig!.code}/`,
    author, ext_id: tk ? tk.id : ig!.code, ts, text: `${h.title} ${h.content}`, title: clip(title || h.content, 160),
  };
}
const linkOf = (p: Post, itemId: string, snippet: string): Link => ({ item_id: itemId, kind: p.kind, url: p.url, title: p.title, author: p.author, snippet: clip(snippet, 280), image: null, ext_id: p.ext_id, posted_at: p.ts || null });

async function search(env: Env, meter: Meter, city: City, ch: Channel): Promise<Hit[]> {
  const social = ch.via === 'tiktok' || ch.via === 'instagram';
  const dom = ch.via === 'tiktok' ? ['tiktok.com'] : ch.via === 'instagram' ? ['instagram.com'] : ch.via === 'riviste' ? city.riviste : ch.via === 'musei' ? city.musei : [];
  return tavily(env, meter, { query: ch.q, range: ch.range, domains: dom, max: social ? 12 : 6, raw: !social });
}

const COMMON_RULES = `- Scrivi in italiano semplice. Usa solo fatti presenti nelle fonti: non inventare date, orari, prezzi, indirizzi. Se un dato manca lascia il campo vuoto.
- title: il nome proprio della cosa o del posto (non un titolo di articolo, tranne che per le "letture").
- what: cos'è, una frase concreta (max 25 parole). why: perché vale la pena, concreto e non pubblicitario (max 25 parole).
- world: "cultura" se riguarda musei, mostre, gallerie, archivi, biblioteche, libri, storia, teatro, architettura; altrimenti "gente" (locali, cibo, mercati, negozi, pop-up, feste, tendenze).
- start_date / end_date: formato YYYY-MM-DD (per i posti sempre aperti lasciali vuoti; evento di un giorno: end_date uguale a start_date; mostre e festival: data di chiusura se c'è). hours: orari in breve. price: prezzo in breve con valuta ("gratis" se gratuito).
- venue: nome del luogo dove si trova o si svolge. address: indirizzo se presente. area: quartiere o paese (puoi dedurlo dal luogo se lo conosci con certezza).
- topic: per mostre, musei, gallerie, spettacoli, libri e letture: il soggetto culturale da cercare in enciclopedia e biblioteca (es. "Jan van Eyck", "Bloomsbury Group"). Vuoto se non c'è.
- url: link specifico della cosa se compare nel testo, altrimenti vuoto. source: numero [n] della fonte da cui l'hai presa.
- quality: da 0 a 1, quanto è notevole, specifica e attuale.`;

export async function discover(env: Env, city: City, meter: Meter, o: { big?: boolean; max?: number; extra?: { query: string; like: string } } = {}): Promise<string> {
  const db = env.DB;
  const day = todayIn(city.tz);
  const row = await db.prepare('SELECT cursor FROM cities WHERE id=?').bind(city.id).first<{ cursor: number }>();
  const cur = row?.cursor || 0;
  const m = monthCtx(city);
  const G = city.gente(m), C = city.cultura(m);
  const n = o.big ? 4 : city.step;
  const pick = (a: Channel[]) => Array.from({ length: Math.min(n, a.length) }, (_, i) => a[(cur + i) % a.length]);
  let chans: Channel[] = o.extra
    ? [{ via: 'web', range: 'month', q: o.extra.query }, { via: 'tiktok', range: 'month', q: `${o.extra.like} ${city.word}` }]
    : [...pick(G), ...pick(C)];
  if (o.max) chans = chans.slice(0, Math.max(1, o.max));

  let err = '';
  const results = await Promise.all(chans.map((ch) => search(env, meter, city, ch).catch((e) => { err = String((e as Error).message); return [] as Hit[]; })));
  const posts: Post[] = [];
  const pages: Hit[] = [];
  for (const hits of results) {
    for (const h of hits) {
      const p = postOf(h);
      if (p) { if (!posts.some((x) => x.url === p.url)) posts.push(p); }
      else if (!/tiktok\.com|instagram\.com|facebook\.com|youtube\.com/.test(h.url) && !pages.some((x) => x.url === h.url)) pages.push(h);
    }
  }
  const finish = async (note: string, ok: boolean) => {
    if (!o.extra) {
      await db.prepare('UPDATE cities SET last_at=?, next_at=?, cursor=?, last_note=? WHERE id=?')
        .bind(Date.now(), Date.now() + (ok ? city.every : 3) * 3600_000, ok ? cur + n : cur, clip(note, 300), city.id).run();
    }
    return `${city.name}: ${note}`;
  };
  if (!posts.length && !pages.length) return finish(err || 'le ricerche non hanno dato risultati', false);

  const where = `${city.name}${city.car ? ' e dintorni (campagna toscana: contano sagre, cantine, borghi, giornali locali)' : ''}`;
  const like = o.extra ? `\n- Interessano soprattutto cose SIMILI a "${o.extra.like}".` : '';

  // A) pagine: riviste, siti dei musei, guide locali
  let room = 60000;
  const pagesText = pages.map((h, i) => {
    const t = clip(h.raw || h.content, Math.max(400, Math.min(6500, room)));
    room -= t.length;
    return `[${i + 1}] ${h.title} — ${h.url}\n${t}`;
  }).join('\n\n');
  const sysPages = `Sei il redattore di una bacheca personale di cose da fare e da scoprire a ${where}.
Le fonti sono riviste, giornali, siti di musei e gallerie, guide locali. Estrai al massimo 18 schede, di tre tipi:
 a) cose con una data: mostre, eventi, spettacoli, incontri, pop-up, mercati, sagre;
 b) luoghi che valgono sempre: musei, gallerie, spazi d'arte, librerie, biblioteche, archivi, case museo, architetture, locali, botteghe;
 c) "lettura" (kind = lettura): un'intervista, una recensione o un approfondimento che vale la pena leggere su un artista, una mostra o un luogo della città. Per le letture: title = titolo breve dell'articolo, what = di cosa parla, why = cosa si impara, url = indirizzo dell'articolo, venue = luogo di cui parla (se c'è).
Regole:
- Non fermarti agli eventi: voglio anche i luoghi e le letture. Escludi elenchi generici, tour generici, cose finite prima di oggi, cose fuori zona, doppioni.
${COMMON_RULES}${like}`;

  // B) post: quello che la gente mostra su TikTok e Instagram
  const postsText = posts.map((p, i) => `[${i + 1}] ${p.kind} ${p.author || ''}${p.ts ? ' (' + new Date(p.ts).toISOString().slice(0, 10) + ')' : ''}: ${clip(p.text, 700)}`).join('\n');
  const sysPosts = `Sei il redattore di una bacheca personale di posti da scoprire a ${where}.
Le fonti sono video TikTok e post Instagram recenti (titolo e didascalia). Per ogni posto, locale, negozio, mercato, mostra o evento PRECISO (con nome proprio) nominato in un post crea una scheda. Al massimo 20 schede.
Regole:
- Un post può nominare più posti: una scheda per ciascuno, tutte con lo stesso numero di fonte.
- Ignora i post che non nominano niente di preciso (vlog generici, "una giornata a…"), le pubblicità di tour, i posti fuori zona.
- what deve dire qualcosa di concreto preso dal post (che cucina, cosa si mangia, cosa si vede, cosa si compra). Se il post non dice niente di concreto sul posto, scartalo.
- why: cosa ne dice o cosa mostra chi ha fatto il post (es. "chi l'ha provato parla di…"), senza inventare.
- Preferisci i posti particolari e le novità a quelli che conoscono tutti i turisti (a quelli dai quality più bassa).
- Se lo stesso posto compare in più post, fai una sola scheda con la fonte più utile.
${COMMON_RULES}${like}`;

  const ask = (system: string, text: string) => llmJSON<{ items: Raw[] }>(env, meter, { system, messages: [{ role: 'user', text: `Oggi è ${day}.\n\nFONTI:\n${text}` }], schema: EXTRACT_SCHEMA, temperature: 0.2, maxTokens: 12000 })
    .then((r) => r.items || []).catch((e) => { err = 'errore del modello: ' + String((e as Error).message); return null; });
  // una dopo l'altra (non insieme): il piano gratuito del modello accetta poche richieste al minuto
  const fromPosts = posts.length ? await ask(sysPosts, postsText) : [];
  const fromPages = pages.length ? await ask(sysPages, pagesText) : [];
  if (fromPages === null && fromPosts === null) return finish(err, false);

  const existing = (await db.prepare('SELECT id, title FROM items WHERE city=?').bind(city.id).all<{ id: string; title: string }>()).results;
  const fresh: Item[] = [];
  const links: Link[] = [];
  const now = Date.now();
  const add = (r: Raw, src: { url: string; name: string }, post?: Post) => {
    const title = txt(r.title, 90);
    const what = txt(r.what, 240);
    if (!title || !what) return;
    const start = isDay(r.start_date) ? r.start_date : null;
    const end = isDay(r.end_date) ? r.end_date : null;
    if (end ? end < day : !!start && start < addDays(day, -30)) return; // già finito
    const dup = fresh.find((e) => sameThing(e.title, title)) || existing.find((e) => sameThing(e.title, title));
    if (dup) { if (post) links.push(linkOf(post, dup.id, post.text)); return; } // già in bacheca: si aggiunge solo il nuovo video
    const kind = (KINDS as readonly string[]).includes(r.kind) ? r.kind : 'posto';
    const url = typeof r.url === 'string' && /^https?:\/\//.test(r.url) && !/tiktok\.com|instagram\.com/.test(r.url) ? r.url : kind === 'lettura' ? src.url : null;
    const price = txt(r.price, 60);
    let area = txt(r.area, 50); // "Londra" o "centro" non sono una zona: meglio lasciarla trovare alla mappa
    if (area && (/^(central|centro|city centre)/i.test(area) || [city.name, city.word].some((w) => norm(area!) === norm(w)))) area = null;
    const it: Item = {
      id: uid(), city: city.id, kind, world: r.world === 'cultura' || kind === 'lettura' ? 'cultura' : 'gente',
      title, norm: norm(title), what, why: txt(r.why, 240), tags: (r.tags || []).filter((t) => (TAGS as readonly string[]).includes(t)).slice(0, 5),
      start_date: start, end_date: end, hours: txt(r.hours, 120), price, free: r.free || /grat|free/i.test(price || '') ? 1 : 0,
      venue: txt(r.venue, 90), address: txt(r.address, 140), area, topic: txt(r.topic, 80), url,
      lat: null, lng: null, image: null, source_url: src.url, source_name: src.name,
      quality: Math.max(0, Math.min(1, Number(r.quality) || 0.5)), enrich: 'pending', origin: 'auto', owner: null, created_at: now, updated_at: now,
    };
    fresh.push(it);
    if (post) links.push(linkOf(post, it.id, post.text));
  };
  for (const r of fromPages || []) { const h = pages[(Number(r.source) || 1) - 1] || pages[0]; if (h) add(r, { url: h.url, name: sourceName(h.url) }); }
  for (const r of fromPosts || []) {
    const p = posts[(Number(r.source) || 0) - 1];
    if (p) add(r, { url: p.url, name: `${p.kind === 'tiktok' ? 'TikTok' : 'Instagram'}${p.author ? ' ' + p.author : ''}` }, p);
  }
  const st = [
    ...fresh.map((it) => insertItemStmt(db, it)),
    ...links.map((l) => db.prepare('INSERT OR IGNORE INTO links(item_id,kind,url,title,author,snippet,image,ext_id,posted_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(l.item_id, l.kind, l.url, l.title, l.author, l.snippet, l.image, l.ext_id, l.posted_at)),
  ];
  for (let i = 0; i < st.length; i += 40) await db.batch(st.slice(i, i + 40));
  const nSoc = fresh.filter((f) => /^(TikTok|Instagram)/.test(f.source_name || '')).length;
  const found = `trovati ${posts.length} post e ${pages.length} pagine`;
  const trouble = fromPages === null || fromPosts === null ? ` — ATTENZIONE ${err}` : '';
  return finish(`${fresh.length} schede nuove (${nSoc} da TikTok/Instagram, ${fresh.length - nSoc} da riviste, musei e guide; ${chans.length} ricerche, ${found})${trouble}`, true);
}

/** Cerca altri video TikTok / post Instagram dell'ultimo mese su una scheda (1 ricerca). */
export async function findSocial(env: Env, it: Item, meter: Meter, bud: Budget, have: string[]): Promise<Link[]> {
  const city = cityOf(it.city);
  const about = (text: string) => coverage(it.title, text) >= 0.6 || (!!it.venue && tokens(it.venue).length >= 2 && coverage(it.venue, text) >= 0.99);
  let found: Post[] = [];
  const take = (hits: Hit[]) => {
    for (const h of hits) {
      const p = postOf(h);
      if (p && about(p.text) && !have.includes(p.url) && !found.some((x) => x.url === p.url)) found.push(p);
    }
  };
  if (env.TAVILY_API_KEY && bud.tavily > 0) {
    bud.tavily--;
    try { take(await tavily(env, meter, { query: `${it.title} ${city.word}`, range: 'month', domains: ['tiktok.com', 'instagram.com'], max: 10 })); } catch { /* si riprova un'altra volta */ }
  }
  if (found.length > 1) { // il modello scarta vlog generici e contenuti fuori tema
    try {
      const r = await llmJSON<{ keep: number[] }>(env, meter, {
        system: 'Ti do una cosa da fare e alcuni contenuti social. Tieni solo quelli che parlano davvero e in modo specifico di quella cosa. Scarta vlog generici, elenchi in cui è citata di passaggio, contenuti su altro o su un\'altra città. Rispondi con gli indici da tenere.',
        messages: [{ role: 'user', text: `COSA: ${it.title} — ${it.what} (${city.name})\n\nCONTENUTI:\n${found.map((c, i) => `[${i}] ${c.kind} ${c.author || ''}: ${clip(c.text, 400)}`).join('\n')}` }],
        schema: { type: 'object', properties: { keep: { type: 'array', items: { type: 'integer' } } }, required: ['keep'] }, temperature: 0, maxTokens: 400,
      });
      if (Array.isArray(r.keep)) found = found.filter((_, i) => r.keep.includes(i));
    } catch { /* teniamo il filtro semplice */ }
  }
  found.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return [...found.filter((s) => s.kind === 'tiktok').slice(0, 4), ...found.filter((s) => s.kind === 'instagram').slice(0, 3)].map((p) => linkOf(p, it.id, p.text));
}

const insertLink = (db: D1Database, l: Link) => db.prepare('INSERT OR IGNORE INTO links(item_id,kind,url,title,author,snippet,image,ext_id,posted_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .bind(l.item_id, l.kind, l.url, l.title, l.author, l.snippet, l.image, l.ext_id, l.posted_at);

/** Credito di un'immagine di anteprima presa da un sito: nome del sito e link alla pagina. */
const siteCredit = (url: string): Credit => ({ t: `Foto: ${sourceName(url) || hostName(url)}`, u: url });

/** Completa una scheda. Con `social` fa anche la ricerca di video e post (costa una ricerca). */
export async function enrichItem(env: Env, it: Item, meter: Meter, bud: Budget, social: boolean): Promise<string> {
  const city = cityOf(it.city);
  const db = env.DB;
  if (it.kind === 'lettura') { // un articolo: basta la sua immagine di anteprima
    const og = it.image ? null : it.url ? await ogImage(it.url) : null;
    const image = it.image || og;
    const credit = og ? creditJson(siteCredit(it.url!)) : it.image_credit ?? null;
    await db.prepare("UPDATE items SET image=?, image_credit=?, enrich='done', updated_at=? WHERE id=?").bind(image, credit, Date.now(), it.id).run();
    return `${it.title}: lettura`;
  }

  const have = (await db.prepare("SELECT url FROM links WHERE item_id=? AND kind IN ('tiktok','instagram')").bind(it.id).all<{ url: string }>()).results.map((r) => r.url);
  const more = social ? await findSocial(env, it, meter, bud, have) : [];
  if (social) meter.add('social');

  // copertina del video più recente (TikTok la dà solo in alcuni paesi)
  let thumb: string | null = null;
  let thumbCredit: Credit | null = null;
  const tkUrl = more.find((x) => x.kind === 'tiktok')?.url || have.find((u) => u.includes('tiktok.com'));
  if (tkUrl) {
    const o = await tiktokOembed(tkUrl);
    thumb = o?.thumb || null;
    thumbCredit = { t: `Foto: TikTok${o?.author ? ' · ' + o.author : ''}`, u: tkUrl };
  }

  // dove si trova
  let pos: { lat: number; lng: number } | null = it.lat != null && it.lng != null ? { lat: it.lat, lng: it.lng } : null;
  let area = it.area;
  if (!pos) {
    const tries = [...new Set([it.venue, it.title, it.address].filter((x): x is string => !!x))].slice(0, 2);
    for (const q of tries) {
      const g = await geocode(q, city);
      if (g) { pos = g; area = area || g.area; break; }
    }
  }

  // il mondo della cultura (enciclopedia, guida, libri) e la foto
  let image = it.image;
  let credit: string | null = it.image_credit ?? null;
  if (!image && it.url && !/tiktok|instagram/.test(hostName(it.url))) {
    image = await ogImage(it.url);
    if (image) credit = creditJson(siteCredit(it.url));
  }
  const cult = await cultureFor(it, city, pos);
  if (!image && cult.image) { image = cult.image; credit = creditJson(cult.credit); }
  if (!image && thumb) { image = thumb; credit = creditJson(thumbCredit); }

  await db.batch([
    ...[...more, ...cult.links].map((l) => insertLink(db, l)),
    db.prepare('UPDATE items SET lat=?, lng=?, area=?, image=?, image_credit=?, enrich=?, updated_at=? WHERE id=?').bind(pos?.lat ?? null, pos?.lng ?? null, area, image, credit, social ? 'done' : 'lite', Date.now(), it.id),
    // se l'enciclopedia era al limite di richieste, la parte culturale si riprova più tardi
    ...(cult.limited ? [db.prepare("INSERT INTO jobs(type,payload,created_at) VALUES('culture',?,?)").bind(JSON.stringify({ item_id: it.id }), Date.now())] : []),
  ]);
  return `${it.title}: ${have.length + more.length} social, ${cult.links.length} cultura${cult.limited ? ' (da riprovare)' : ''}, ${pos ? 'sulla mappa' : 'senza posizione'}${image ? ', foto' : ''}`;
}

/** Enciclopedia, guida di viaggio, libri e una foto per una scheda. `limited` = i siti hanno detto "troppe richieste". */
async function cultureFor(it: Item, city: City, pos: { lat: number; lng: number } | null): Promise<{ links: Link[]; image: string | null; credit: Credit | null; limited: boolean }> {
  const mk = (kind: string, url: string, o: Partial<Link> = {}): Link => ({ item_id: it.id, kind, url, title: null, author: null, snippet: null, image: null, ext_id: null, posted_at: null, ...o });
  const links: Link[] = [];
  const place = it.venue || it.title;
  const wPlace = await wikipedia(place, ['it', 'en'], city.car ? [city.word, 'toscana', 'tuscany'] : [city.word, city.name]);
  if (wPlace) links.push(mk('wikipedia', wPlace.url, { title: wPlace.title, snippet: wPlace.extract, image: wPlace.image }));
  let wTopic = null;
  if (it.topic && norm(it.topic) !== norm(place)) {
    wTopic = await wikipedia(it.topic);
    if (wTopic && wTopic.url !== wPlace?.url) links.push(mk('wikipedia', wTopic.url, { title: wTopic.title, snippet: wTopic.extract, image: wTopic.image }));
  }
  const guide = (await wikivoyage(place, 'it', city)) || (city.lang === 'en' ? await wikivoyage(place, 'en', city) : null);
  if (guide) links.push(mk('guida', guide.url, { title: `Wikivoyage — ${guide.title}`, snippet: guide.snippet }));
  if (it.topic) { // libri solo se c'è un argomento preciso: sul solo nome del luogo escono titoli a caso
    for (const b of await books(it.topic)) links.push(mk('libro', b.url, { title: b.title, author: b.author, snippet: b.year ? String(b.year) : null, image: b.image }));
  }
  const w = wPlace?.image ? wPlace : wTopic?.image ? wTopic : null;
  if (w) return { links, image: w.image, credit: await wikiPhotoCredit(w), limited: wikiLimited() };
  const near = pos ? await commonsPhoto(pos.lat, pos.lng) : null;
  return { links, image: near?.url || null, credit: near?.credit || null, limited: wikiLimited() };
}

/** Riprova la parte culturale delle schede rimaste senza (fino a 3 per volta). */
async function retryCulture(env: Env): Promise<string[]> {
  const db = env.DB;
  const log: string[] = [];
  if (wikiLimited()) return log;
  const jobs = (await db.prepare("SELECT id, payload FROM jobs WHERE type='culture' AND status='pending' ORDER BY id LIMIT 3").all<{ id: number; payload: string }>()).results;
  for (const j of jobs) {
    const r = await db.prepare('SELECT * FROM items WHERE id=?').bind(JSON.parse(j.payload).item_id).first();
    if (r) {
      const it = rowToItem(r);
      const cult = await cultureFor(it, cityOf(it.city), it.lat != null && it.lng != null ? { lat: it.lat, lng: it.lng } : null);
      if (cult.limited) break; // ancora al limite: resta in coda
      await db.batch([
        ...cult.links.map((l) => insertLink(db, l)),
        db.prepare('UPDATE items SET image_credit=CASE WHEN image IS NULL THEN ? ELSE image_credit END, image=COALESCE(image, ?), updated_at=? WHERE id=?').bind(creditJson(cult.credit), cult.image, Date.now(), it.id),
        db.prepare("UPDATE jobs SET status='done' WHERE id=?").bind(j.id),
      ]);
      log.push(`${it.title}: +${cult.links.length} cultura${cult.image && !it.image ? ', foto' : ''}`);
    } else await db.prepare("UPDATE jobs SET status='done' WHERE id=?").bind(j.id).run();
  }
  return log;
}

/** Quando apri una scheda che non ha ancora avuto la sua ricerca social: la fa adesso (con un tetto giornaliero). */
export async function socialOnDemand(env: Env, itemId: string): Promise<boolean> {
  const db = env.DB;
  const r = await db.prepare('SELECT * FROM items WHERE id=?').bind(itemId).first();
  if (!r) return false;
  const it = rowToItem(r);
  if (it.enrich !== 'lite') return false;
  const meter = new Meter();
  try {
    const bud = await budget(env);
    if (bud.tavily <= 0 || (bud.month.ondemand?.d || 0) >= 12) return false;
    const have = (await db.prepare("SELECT url FROM links WHERE item_id=? AND kind IN ('tiktok','instagram')").bind(it.id).all<{ url: string }>()).results.map((x) => x.url);
    const more = await findSocial(env, it, meter, bud, have);
    meter.add('ondemand');
    await db.batch([...more.map((l) => insertLink(db, l)), db.prepare("UPDATE items SET enrich='done', updated_at=? WHERE id=?").bind(Date.now(), it.id)]);
    return true;
  } finally {
    await meter.flush(db);
  }
}

/** Completa subito una scheda appena salvata, così compare sulla mappa senza aspettare il timer. */
export async function completeNow(env: Env, itemId: string): Promise<void> {
  const claim = await env.DB.prepare("UPDATE items SET enrich='working' WHERE id=? AND enrich='pending'").bind(itemId).run();
  if (claim.meta.changes !== 1) return;
  const r = await env.DB.prepare('SELECT * FROM items WHERE id=?').bind(itemId).first();
  if (!r) return;
  const meter = new Meter();
  try { await enrichItem(env, rowToItem(r), meter, await budget(env), false); }
  catch { await env.DB.prepare("UPDATE items SET enrich='pending' WHERE id=?").bind(itemId).run(); }
  finally { await meter.flush(env.DB); }
}

const EN_WORDS: Record<string, string> = {
  evento: 'events', mostra: 'exhibitions', popup: 'pop-ups', mercato: 'markets', locale: 'bars restaurants', posto: 'places', museo: 'museums', spettacolo: 'shows',
  libreria: 'bookshops', esperienza: 'experiences', galleria: 'galleries', arte: 'art', moda: 'fashion', fotografia: 'photography', storia: 'history', architettura: 'architecture', musica: 'music',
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
  return 'altre così — ' + (await discover(env, city, meter, { extra: { query, like: `${words}` } }));
}

/** Un passo di lavoro. Chiamato dal timer e dal pulsante "Aggiorna ora". Resta piccolo per stare nei limiti gratuiti. */
export async function tick(env: Env, o: { city?: string; only?: 'complete' } = {}): Promise<string[]> {
  const db = env.DB;
  const meter = new Meter();
  const log: string[] = [];
  try {
    const bud = await budget(env);
    if (!o.city) {
      const job = await db.prepare("SELECT id, payload FROM jobs WHERE type='more' AND status='pending' ORDER BY id LIMIT 1").first<{ id: number; payload: string }>();
      if (job) {
        const claim = await db.prepare("UPDATE jobs SET status='done' WHERE id=? AND status='pending'").bind(job.id).run();
        if (claim.meta.changes === 1 && bud.tavily >= 2) {
          log.push(await moreLike(env, meter, JSON.parse(job.payload).item_id));
          return log;
        }
      }
    }
    let discovered = false;
    const due = o.only ? null : o.city ? { id: o.city } : await db.prepare('SELECT id FROM cities WHERE next_at<=? ORDER BY next_at LIMIT 1').bind(Date.now()).first<{ id: string }>();
    if (due) {
      if (bud.tavily >= 2) {
        const city = cityOf(due.id);
        const n = (await db.prepare('SELECT COUNT(*) AS n FROM items WHERE city=?').bind(city.id).first<{ n: number }>())?.n || 0;
        const before = bud.tavily;
        log.push(await discover(env, city, meter, { big: n < 60, max: bud.tavily })); // prima volta: giro grande
        bud.tavily = Math.max(0, before - 8);
        discovered = true;
      } else log.push('ricerche di oggi esaurite: riprendo domani');
    }
    if (!discovered || o.city) {
      const lim = o.city && !o.only ? 2 : 3;
      const sql = `SELECT * FROM items WHERE enrich='pending' ${o.city ? 'AND city=?' : ''} ORDER BY (origin='user') DESC, quality DESC, created_at DESC LIMIT ${lim}`;
      const rows = (o.city ? await db.prepare(sql).bind(o.city).all() : await db.prepare(sql).all()).results.map(rowToItem);
      let auto = Math.max(0, 6 - (bud.month.social?.d || 0)); // ricerche social automatiche: poche al giorno, per le schede migliori
      for (const it of rows) {
        try {
          const social = it.kind !== 'lettura' && bud.tavily > 0 && (it.origin === 'user' || (it.quality >= 0.8 && auto > 0));
          if (social) auto--;
          log.push(await enrichItem(env, it, meter, bud, social));
        } catch (e) {
          log.push(`errore su "${it.title}": ${String((e as Error).message)}`);
          await db.prepare("UPDATE items SET enrich='error' WHERE id=?").bind(it.id).run();
        }
      }
      if (rows.length < lim) log.push(...(await retryCulture(env)));
      if (!log.length) log.push('niente da fare: tutto aggiornato');
    }
  } finally {
    await meter.flush(db);
  }
  return log;
}
