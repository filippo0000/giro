// L'assistente: conosce la lista salvata, la bacheca, i gusti, il meteo e la posizione.
// Risponde con un testo + eventuali AZIONI (salva, ricorda, aggiungi, cerca…) + eventuale PIANO della giornata.
import type { Env, Item, Profile } from './types';
import { cityOf, type City } from './cities';
import { Meter, budget, getProfile, saveProfileStmt, insertItemStmt, rowToItem } from './db';
import { loadFeed, loadSaved, type FeedItem } from './feed';
import { learn, type Mark } from './recommender';
import { tavily, geocode, weather, weatherWord, type Hit } from './providers';
import { llmJSON } from './llm';
import { uid as newId, norm, haversineKm, clip, todayIn, sourceName } from './util';

interface Action { type: string; item_id?: string; text?: string; title?: string; where?: string; query?: string }
interface Stop { item_id?: string; title: string; start: string; end?: string; note?: string; lat?: number; lng?: number; leg?: string }
interface Out { reply: string; actions?: Action[]; show?: string[]; plan?: { title: string; day?: string; stops: Stop[] } }

const S = { type: 'string' };
const SCHEMA = {
  type: 'object',
  properties: {
    reply: S,
    actions: { type: 'array', items: { type: 'object', properties: { type: { type: 'string', enum: ['save', 'dismiss', 'remember', 'forget', 'add', 'base', 'search'] }, item_id: S, text: S, title: S, where: S, query: S }, required: ['type'] } },
    show: { type: 'array', items: S },
    plan: { type: 'object', properties: { title: S, day: S, stops: { type: 'array', items: { type: 'object', properties: { item_id: S, title: S, start: S, end: S, note: S }, required: ['title', 'start'] } } }, required: ['title', 'stops'] },
  },
  required: ['reply'],
};

function line(it: FeedItem, from: { lat: number; lng: number } | null, withCity = false): string {
  const when = it.start_date || it.end_date ? ` | quando: ${it.start_date && it.end_date && it.start_date !== it.end_date ? `dal ${it.start_date} al ${it.end_date}` : it.start_date ? it.start_date : `fino al ${it.end_date}`}` : '';
  const dist = from && it.lat != null && it.lng != null ? ` | distanza: ${haversineKm(from, { lat: it.lat, lng: it.lng }).toFixed(1)} km` : '';
  return `[${it.id}] ${it.title} — ${it.kind}${withCity ? ', ' + cityOf(it.city).name : ''}${it.area ? ', ' + it.area : ''}${when}${it.hours ? ' | orari: ' + it.hours : ''}${it.price ? ' | prezzo: ' + it.price : ''}${dist} | ${clip(it.what, 110)}`;
}

function legText(km: number, car: boolean): string {
  if (car) return `≈ ${Math.max(5, Math.round((km * 1.4 / 45) * 60 + 4))} min in auto (${km.toFixed(1)} km)`;
  if (km * 1.3 <= 1.6) return `≈ ${Math.max(2, Math.round((km * 1.3 / 4.6) * 60))} min a piedi`;
  return `≈ ${Math.round((km * 1.3 / 17) * 60 + 8)} min con i mezzi (${km.toFixed(1)} km)`;
}

export async function chat(env: Env, uid: string, body: { message: string; city: string; loc?: { lat: number; lng: number } | null }) {
  const db = env.DB;
  const meter = new Meter();
  meter.add('chat');
  const city: City = cityOf(body.city);
  const message = clip(body.message, 1500);
  try {
    const bud = await budget(env);
    if (bud.chat <= 0) return { reply: 'Per oggi ho finito i messaggi gratuiti. Riprova domani.', meta: {} };
    const profile = await getProfile(db, uid);
    const [saved, feed, meteo, hist] = await Promise.all([
      loadSaved(env, uid),
      loadFeed(env, uid, profile, city.id, 'tutto', 'tutti'),
      weather(db, city),
      db.prepare('SELECT role, content FROM chat WHERE user_id=? ORDER BY id DESC LIMIT 10').bind(uid).all<{ role: string; content: string }>(),
    ]);
    const base = profile.base[city.id] || null;
    const near = body.loc && haversineKm(body.loc, city) < 80 ? body.loc : null;
    const from = near || base;
    const board = feed.filter((f) => !saved.some((s) => s.id === f.id)).slice(0, 28);
    const known = new Map<string, FeedItem>([...saved, ...feed].map((x) => [x.id, x]));
    const likes = Object.entries(profile.w).filter(([k, v]) => !k.includes(':') && v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);
    const nope = Object.entries(profile.w).filter(([k, v]) => !k.includes(':') && v <= -1).map(([k]) => k);
    const nowText = new Intl.DateTimeFormat('it-IT', { timeZone: city.tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date());

    const system = `Sei "Giro", l'assistente di viaggio personale${profile.name ? ' di ' + profile.name : ''}. Parli italiano semplice, tono da amico pratico, risposte brevi (di solito sotto le 100 parole).
Città attiva: ${city.name}. Adesso lì è ${nowText} (oggi = ${todayIn(city.tz)}). Spostamenti: ${city.car ? 'in auto' : 'a piedi e con i mezzi'}.

COME LAVORI
- Per proporre posti usa le schede elencate sotto (prima i SALVATI, poi la BACHECA). Quando ne nomini una metti il suo codice in "show" (massimo 6). Non scrivere mai i codici tra parentesi quadre dentro "reply".
- Non inventare orari, prezzi o date: se mancano di' "da verificare".
- Se chiede di usare "le cose salvate", usa i SALVATI; aggiungi qualcosa dalla BACHECA solo se serve a completare, e dillo.
- Quando parli del meteo guarda la riga del giorno giusto (non quello di oggi se il piano è per un altro giorno).
- In plan.day scrivi la data in formato YYYY-MM-DD.
- Se ti chiede di organizzare una giornata o un pezzo di giornata, compila "plan": tappe in ordine con orari realistici (HH:MM), raggruppate per zona, rispettando date e orari delle schede e il meteo. Per le tappe prese dalle schede metti item_id. Puoi aggiungere tappe libere (pranzo, pausa) senza item_id. In "reply" spiega il piano in due o tre frasi, senza ripetere tutte le tappe.
- Se dice un gusto o un fatto stabile su di sé (cosa ama o non ama, budget, dieta, con chi viaggia, date del viaggio) usa l'azione "remember" con text breve in terza persona.
- Se dice dove alloggia o da dove parte: azione "base" con where (indirizzo o zona).
- Se chiede di salvare o scartare una scheda: "save" / "dismiss" con item_id.
- Se nomina un posto suo che vuole aggiungere alla lista: "add" con title e where (zona o indirizzo) e text (una riga su cos'è).
- Se serve qualcosa che non è nelle schede (un posto non in elenco, una novità, un'informazione pratica): UNA sola azione "search" con query precisa${city.lang === 'en' ? ' in inglese' : ''}; in reply scrivi solo una frase tipo "Cerco subito…". Riceverai i risultati e risponderai dopo.
- L'app ha già una MAPPA: la scheda "Mappa" in basso mostra tutti i posti salvati, toccando un posto compare "Portami lì" che apre Google Maps con il percorso; lo stesso pulsante c'è dentro ogni scheda e nella lista Salvati. Se chiede come vedere i salvati sulla mappa o come arrivare in un posto, spiegaglielo così. Un posto appena salvato può comparire sulla mappa dopo qualche minuto.
- Se non c'è niente di adatto dillo con sincerità e proponi un'alternativa.

CHI È
${profile.facts.length ? profile.facts.map((f) => '- ' + f).join('\n') : '- (ancora nessuna informazione: se utile, fai una domanda sui suoi gusti)'}
${likes.length ? 'Gli piace (imparato dai salvataggi): ' + likes.join(', ') : ''}${nope.length ? '\nNon gli interessa: ' + nope.join(', ') : ''}
${from ? `Punto di partenza per le distanze: ${near ? 'la sua posizione attuale' : base!.label}.` : 'Posizione non nota.'}

METEO ${city.name}
${meteo ? meteo.days.slice(0, 5).map((d) => `${d.day}: ${weatherWord(d.code)}, ${d.tmin}–${d.tmax}°C${d.rain != null ? ', pioggia ' + d.rain + '%' : ''}`).join('\n') : 'non disponibile'}

SALVATI (${saved.length})
${saved.length ? saved.slice(0, 50).map((s) => line(s, s.city === city.id ? from : null, true)).join('\n') : '(nessuno)'}

BACHECA ${city.name} (le più adatte a lui)
${board.length ? board.map((s) => line(s, from)).join('\n') : '(vuota: la bacheca si sta ancora riempiendo)'}`;

    const messages = hist.results.reverse().map((m) => ({ role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const), text: m.content }));
    while (messages.length && messages[0].role === 'assistant') messages.shift();
    messages.push({ role: 'user', text: message });

    let out = await llmJSON<Out>(env, meter, { system, messages, schema: SCHEMA, temperature: 0.5, maxTokens: 4000 });
    let sources: { title: string; url: string }[] = [];
    const search = (out.actions || []).find((a) => a.type === 'search' && a.query);
    if (search) {
      let hits: Hit[] = [];
      if (bud.tavily > 0) { try { hits = await tavily(env, meter, { query: search.query!, range: 'month', max: 5 }); } catch { /* sotto */ } }
      const block = hits.length
        ? `\n\nRISULTATI DELLA RICERCA "${search.query}"\n${hits.map((h, i) => `[${i + 1}] ${h.title} (${sourceName(h.url)})\n${clip(h.content, 500)}`).join('\n')}\n\nOra rispondi usando questi risultati (cita le fonti per nome). Non usare più "search". Se trovi un posto o evento preciso che gli serve puoi aggiungerlo con "add".`
        : `\n\nLa ricerca "${search.query}" non è disponibile adesso: rispondi con quello che sai, dicendo che non hai potuto verificare. Non usare "search".`;
      out = await llmJSON<Out>(env, meter, { system: system + block, messages, schema: SCHEMA, temperature: 0.5, maxTokens: 4000 });
      sources = hits.slice(0, 3).map((h) => ({ title: clip(h.title, 70), url: h.url }));
    }

    // esegue le azioni
    const done: string[] = [];
    const st: D1PreparedStatement[] = [];
    let dirty = false;
    const find = async (id?: string): Promise<Item | null> => {
      if (!id) return null;
      const clean = id.replace(/[^a-z0-9]/gi, '');
      if (known.has(clean)) return known.get(clean)!;
      const r = await db.prepare('SELECT * FROM items WHERE id=?').bind(clean).first();
      return r ? rowToItem(r) : null;
    };
    const setMark = (it: Item, state: Mark) => {
      learn(profile, it, state, ((known.get(it.id)?.mark as Mark) || 'none'));
      dirty = true;
      st.push(db.prepare('INSERT INTO marks(user_id,item_id,state,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id,item_id) DO UPDATE SET state=excluded.state').bind(uid, it.id, state, Date.now()));
    };
    for (const a of (out.actions || []).slice(0, 8)) {
      if (a.type === 'save' || a.type === 'dismiss') {
        const it = await find(a.item_id);
        if (it) { setMark(it, a.type === 'save' ? 'saved' : 'dismissed'); done.push(`${a.type === 'save' ? 'Salvato' : 'Tolto dalla bacheca'}: ${it.title}`); }
      } else if (a.type === 'remember' && a.text) {
        const t = clip(a.text, 160);
        if (!profile.facts.some((f) => norm(f) === norm(t))) { profile.facts = [...profile.facts, t].slice(-30); dirty = true; done.push(`Me lo ricordo: ${t}`); }
      } else if (a.type === 'forget' && a.text) {
        const n = norm(a.text);
        const before = profile.facts.length;
        profile.facts = profile.facts.filter((f) => !norm(f).includes(n) && !n.includes(norm(f)));
        if (profile.facts.length < before) { dirty = true; done.push('Dimenticato'); }
      } else if (a.type === 'base' && a.where) {
        const g = await geocode(a.where, city);
        if (g) { profile.base[city.id] = { label: clip(a.where, 60), lat: g.lat, lng: g.lng }; dirty = true; done.push(`Punto di partenza a ${city.name}: ${clip(a.where, 60)}`); }
        else done.push(`Non ho trovato "${clip(a.where, 60)}" sulla mappa`);
      } else if (a.type === 'add' && a.title) {
        const title = clip(a.title, 90);
        const dup = [...known.values()].find((k) => norm(k.title) === norm(title));
        if (dup) { setMark(dup, 'saved'); done.push(`Salvato: ${dup.title}`); continue; }
        const g = (await geocode(a.where ? `${title}, ${a.where}` : title, city)) || (a.where ? await geocode(a.where, city) : null);
        const now = Date.now();
        const it: Item = {
          id: newId(), city: city.id, kind: 'posto', world: 'gente', title, norm: norm(title), what: clip(a.text, 240) || 'Aggiunto da te parlando con l\'assistente.', why: null, tags: [],
          start_date: null, end_date: null, hours: null, price: null, free: 0, venue: null, address: a.where ? clip(a.where, 140) : null, area: null, topic: null, url: null,
          lat: g?.lat ?? null, lng: g?.lng ?? null, image: null, source_url: sources[0]?.url || null, source_name: sources[0] ? sourceName(sources[0].url) : 'Tu',
          quality: 0.8, enrich: 'pending', origin: 'user', owner: uid, created_at: now, updated_at: now,
        };
        st.push(insertItemStmt(db, it));
        st.push(db.prepare('INSERT OR REPLACE INTO marks(user_id,item_id,state,created_at) VALUES(?,?,?,?)').bind(uid, it.id, 'saved', now));
        known.set(it.id, { ...it, mark: 'saved', score: 0, reason: null, social: { tiktok: 0, instagram: 0, culture: 0, last: 0 } });
        out.show = [...(out.show || []), it.id];
        done.push(`Aggiunto ai salvati: ${title}${g ? '' : ' (senza posizione sulla mappa)'}`);
      }
    }

    // piano: aggiunge coordinate e tempi di spostamento calcolati
    let plan = out.plan && Array.isArray(out.plan.stops) && out.plan.stops.length ? out.plan : undefined;
    if (plan) {
      let prev: { lat: number; lng: number } | null = null;
      plan.stops = plan.stops.slice(0, 12).map((s) => {
        const it = s.item_id ? known.get(s.item_id.replace(/[^a-z0-9]/gi, '')) : undefined;
        const stop: Stop = { title: clip(it?.title || s.title, 90), start: clip(s.start, 8), end: s.end ? clip(s.end, 8) : undefined, note: s.note ? clip(s.note, 200) : undefined, item_id: it?.id };
        if (it && it.lat != null && it.lng != null) {
          stop.lat = it.lat; stop.lng = it.lng;
          if (prev) stop.leg = legText(haversineKm(prev, { lat: it.lat, lng: it.lng }), city.car);
          prev = { lat: it.lat, lng: it.lng };
        }
        return stop;
      });
    }
    const show = [...new Set((out.show || []).map((id) => String(id).replace(/[^a-z0-9]/gi, '')))].map((id) => known.get(id)).filter((x): x is FeedItem => !!x).slice(0, 6)
      .map((x) => ({ id: x.id, title: x.title, kind: x.kind, world: x.world, image: x.image, area: x.area }));
    const reply = clip((out.reply || '').replace(/\[[a-z0-9]{8}\]/g, ''), 3000) || 'Non ho capito bene, me lo ridici?';
    const meta = { show, plan, done, sources };
    if (dirty) st.push(saveProfileStmt(db, uid, profile));
    const now = Date.now();
    st.push(db.prepare('INSERT INTO chat(user_id,role,content,meta,created_at) VALUES(?,?,?,?,?)').bind(uid, 'user', message, null, now));
    st.push(db.prepare('INSERT INTO chat(user_id,role,content,meta,created_at) VALUES(?,?,?,?,?)').bind(uid, 'assistant', reply, JSON.stringify(meta), now + 1));
    await db.batch(st);
    return { reply, meta };
  } finally {
    await meter.flush(db);
  }
}
