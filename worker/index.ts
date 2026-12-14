import { Hono } from 'hono';
import type { Env } from './types';
import { CITIES, cityOf } from './cities';
import { ensureSchema, getProfile, saveProfileStmt, rowToItem, budget, emptyProfile } from './db';
import { loadFeed, loadSaved } from './feed';
import { learn, type Mark } from './recommender';
import { weather } from './providers';
import { tick, socialOnDemand, completeNow } from './pipeline';
import { chat } from './assistant';
import { uid as newId, clip, todayIn } from './util';

type Ctx = { Bindings: Env; Variables: { uid: string } };
const app = new Hono<Ctx>();

app.onError((e, c) => {
  console.error(e);
  return c.json({ error: String((e as Error).message || e) }, 500);
});

app.use('/api/*', async (c, next) => {
  await ensureSchema(c.env.DB);
  const p = c.req.path;
  const open = p === '/api/config' || (p.startsWith('/api/share/') && c.req.method === 'GET');
  if (!open) {
    // Codice d'ingresso (facoltativo): protegge le chiavi gratuite da chi trova l'indirizzo dell'app.
    if (c.env.APP_PASSCODE && c.req.header('x-pass') !== c.env.APP_PASSCODE) return c.json({ error: 'Codice d\'ingresso sbagliato', code: 'PASS' }, 401);
    const uid = (c.req.header('x-user') || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
    if (uid.length < 12) return c.json({ error: 'Utente mancante' }, 400);
    c.set('uid', uid);
  }
  await next();
});

app.get('/api/config', (c) => c.json({
  name: 'Giro',
  pass: !!c.env.APP_PASSCODE,
  cities: CITIES.map((x) => ({ id: x.id, name: x.name, lat: x.lat, lng: x.lng, car: x.car })),
}));

app.get('/api/feed', async (c) => {
  const uid = c.get('uid');
  const city = cityOf(c.req.query('city') || '');
  const profile = await getProfile(c.env.DB, uid);
  const [items, meteo, row] = await Promise.all([
    loadFeed(c.env, uid, profile, city.id, c.req.query('when') || 'tutto', c.req.query('world') || 'tutti'),
    weather(c.env.DB, city).catch(() => null),
    c.env.DB.prepare('SELECT last_at FROM cities WHERE id=?').bind(city.id).first<{ last_at: number }>(),
  ]);
  return c.json({ items, weather: meteo?.days.slice(0, 3) || [], today: todayIn(city.tz), updated: row?.last_at || 0, base: profile.base[city.id] || null });
});

app.get('/api/items/:id', async (c) => {
  const db = c.env.DB;
  const id = c.req.param('id');
  const r = await db.prepare('SELECT i.*, m.state AS mark FROM items i LEFT JOIN marks m ON m.item_id=i.id AND m.user_id=? WHERE i.id=?').bind(c.get('uid'), id).first<any>();
  if (!r) return c.json({ error: 'Scheda non trovata' }, 404);
  const links = (await db.prepare('SELECT kind,url,title,author,snippet,image,ext_id,posted_at FROM links WHERE item_id=? ORDER BY posted_at DESC').bind(id).all()).results;
  return c.json({ item: { ...rowToItem(r), mark: r.mark || null }, links });
});

// Aprendo una scheda: se non ha ancora avuto la sua ricerca di video e post, la fa adesso.
app.post('/api/items/:id/social', async (c) => {
  const id = c.req.param('id');
  const done = await socialOnDemand(c.env, id).catch(() => false);
  const links = (await c.env.DB.prepare('SELECT kind,url,title,author,snippet,image,ext_id,posted_at FROM links WHERE item_id=? ORDER BY posted_at DESC').bind(id).all()).results;
  return c.json({ done, links });
});

app.post('/api/items/:id/mark', async (c) => {
  const db = c.env.DB;
  const uid = c.get('uid');
  const id = c.req.param('id');
  const { state } = await c.req.json<{ state: Mark }>();
  if (!['saved', 'dismissed', 'more', 'none'].includes(state)) return c.json({ error: 'Stato non valido' }, 400);
  const r = await db.prepare('SELECT * FROM items WHERE id=?').bind(id).first();
  if (!r) return c.json({ error: 'Scheda non trovata' }, 404);
  const prev = ((await db.prepare('SELECT state FROM marks WHERE user_id=? AND item_id=?').bind(uid, id).first<{ state: Mark }>())?.state || 'none') as Mark;
  const profile = await getProfile(db, uid);
  learn(profile, rowToItem(r), state, prev);
  const st = [
    saveProfileStmt(db, uid, profile),
    state === 'none'
      ? db.prepare('DELETE FROM marks WHERE user_id=? AND item_id=?').bind(uid, id)
      : db.prepare('INSERT INTO marks(user_id,item_id,state,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id,item_id) DO UPDATE SET state=excluded.state').bind(uid, id, state, Date.now()),
  ];
  let queued = false;
  if (state === 'more' && prev !== 'more') {
    const today = await db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE type='more' AND created_at>?").bind(Date.now() - 86400000).first<{ n: number }>();
    if ((today?.n || 0) < 8) { st.push(db.prepare("INSERT INTO jobs(type,payload,created_at) VALUES('more',?,?)").bind(JSON.stringify({ item_id: id }), Date.now())); queued = true; }
  }
  await db.batch(st);
  if ((state === 'saved' || state === 'more') && (r as any).enrich === 'pending') c.executionCtx.waitUntil(completeNow(c.env, id).catch((e) => console.error(e)));
  if (queued) c.executionCtx.waitUntil(tick(c.env).catch((e) => console.error(e)));
  return c.json({ ok: true, state, queued });
});

app.get('/api/saved', async (c) => c.json({ items: await loadSaved(c.env, c.get('uid')) }));

app.get('/api/chat', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, role, content, meta, created_at FROM chat WHERE user_id=? ORDER BY id DESC LIMIT 60').bind(c.get('uid')).all<any>();
  return c.json({ messages: results.reverse().map((m) => ({ ...m, meta: m.meta ? JSON.parse(m.meta) : null })) });
});

app.post('/api/chat', async (c) => {
  const body = await c.req.json<{ message: string; city: string; loc?: { lat: number; lng: number } | null }>();
  if (!body.message?.trim()) return c.json({ error: 'Messaggio vuoto' }, 400);
  const loc = body.loc && Number.isFinite(body.loc.lat) && Number.isFinite(body.loc.lng) ? { lat: +body.loc.lat, lng: +body.loc.lng } : null;
  return c.json(await chat(c.env, c.get('uid'), { message: body.message, city: body.city, loc }));
});

app.delete('/api/chat', async (c) => {
  await c.env.DB.prepare('DELETE FROM chat WHERE user_id=?').bind(c.get('uid')).run();
  return c.json({ ok: true });
});

// Cancella tutto quello che riguarda l'utente (diritto alla cancellazione, GDPR art. 17).
app.delete('/api/me', async (c) => {
  const db = c.env.DB;
  const uid = c.get('uid');
  await db.batch(['chat', 'marks', 'shares'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(uid)).concat(db.prepare('DELETE FROM users WHERE id=?').bind(uid)));
  return c.json({ ok: true });
});

app.get('/api/me', async (c) => c.json({ profile: await getProfile(c.env.DB, c.get('uid')) }));

app.put('/api/me', async (c) => {
  const b = await c.req.json<{ name?: string; home?: string; facts?: string[]; resetTastes?: boolean }>();
  const p = await getProfile(c.env.DB, c.get('uid'));
  if (typeof b.name === 'string') p.name = clip(b.name, 40) || undefined;
  if (typeof b.home === 'string') p.home = cityOf(b.home).id;
  if (Array.isArray(b.facts)) p.facts = b.facts.map((f) => clip(String(f), 160)).filter(Boolean).slice(0, 30);
  if (b.resetTastes) p.w = emptyProfile().w;
  await saveProfileStmt(c.env.DB, c.get('uid'), p).run();
  return c.json({ profile: p });
});

app.post('/api/share', async (c) => {
  const db = c.env.DB;
  const uid = c.get('uid');
  const b = await c.req.json<{ ids?: string[]; city?: string; title?: string }>();
  let ids = (b.ids || []).map((x) => String(x).replace(/[^a-z0-9]/gi, '')).filter(Boolean);
  if (!ids.length) ids = (await loadSaved(c.env, uid)).filter((i) => !b.city || i.city === b.city).map((i) => i.id);
  ids = ids.slice(0, 60);
  if (!ids.length) return c.json({ error: 'Non hai ancora niente da condividere' }, 400);
  const profile = await getProfile(db, uid);
  const title = clip(b.title || '', 80) || (ids.length === 1 ? '' : `${profile.name ? 'La lista di ' + profile.name : 'Una lista'}${b.city ? ' — ' + cityOf(b.city).name : ''}`);
  const id = newId(10);
  await db.prepare('INSERT INTO shares(id,user_id,title,item_ids,created_at) VALUES(?,?,?,?,?)').bind(id, uid, title, JSON.stringify(ids), Date.now()).run();
  return c.json({ id, path: `/s/${id}` });
});

// Pagina condivisa: pubblica, sola lettura, non consuma ricerche.
app.get('/api/share/:id', async (c) => {
  const db = c.env.DB;
  const s = await db.prepare('SELECT title, item_ids FROM shares WHERE id=?').bind(c.req.param('id')).first<{ title: string; item_ids: string }>();
  if (!s) return c.json({ error: 'Lista non trovata' }, 404);
  const ids: string[] = JSON.parse(s.item_ids);
  const q = ids.map(() => '?').join(',');
  const items = (await db.prepare(`SELECT * FROM items WHERE id IN (${q})`).bind(...ids).all()).results.map(rowToItem);
  const links = (await db.prepare(`SELECT item_id,kind,url,title,author,snippet,image,ext_id,posted_at FROM links WHERE item_id IN (${q}) ORDER BY posted_at DESC`).bind(...ids).all()).results;
  items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return c.json({ title: s.title, items, links });
});

app.post('/api/refresh', async (c) => {
  const b = await c.req.json<{ city?: string; only?: 'complete' }>().catch(() => ({} as { city?: string; only?: 'complete' }));
  const log = await tick(c.env, { city: b.city ? cityOf(b.city).id : undefined, only: b.only === 'complete' ? 'complete' : undefined });
  return c.json({ log });
});

app.get('/api/status', async (c) => {
  const db = c.env.DB;
  const [cities, pend, bud] = await Promise.all([
    db.prepare('SELECT c.id, c.last_at, c.next_at, c.last_note, (SELECT COUNT(*) FROM items i WHERE i.city=c.id) AS n FROM cities c').all<any>(),
    db.prepare("SELECT COUNT(*) AS n FROM items WHERE enrich='pending'").first<{ n: number }>(),
    budget(c.env),
  ]);
  return c.json({
    cities: CITIES.map((x) => ({ id: x.id, name: x.name, every: x.every, ...(cities.results.find((r) => r.id === x.id) || {}) })),
    pending: pend?.n || 0,
    usage: bud.month,
    left: { tavily: bud.tavily, serper: bud.serper, chat: bud.chat },
    model: `${c.env.LLM_PROVIDER || 'gemini'} / ${c.env.LLM_MODEL || 'gemini-3.5-flash-lite'}`,
    keys: { gemini: !!c.env.GEMINI_API_KEY, tavily: !!c.env.TAVILY_API_KEY, serper: !!c.env.SERPER_API_KEY },
  });
});

app.all('/api/*', (c) => c.json({ error: 'Non trovato' }, 404));

export default {
  fetch: app.fetch,
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(ensureSchema(env.DB).then(() => tick(env)).then((log) => console.log(log.join(' | '))));
  },
} satisfies ExportedHandler<Env>;
