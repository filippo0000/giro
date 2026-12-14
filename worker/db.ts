import type { Env, Item, Profile } from './types';
import { CITIES } from './cities';

const DDL = [
  `CREATE TABLE IF NOT EXISTS cities (id TEXT PRIMARY KEY, last_at INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, cursor INTEGER NOT NULL DEFAULT 0, last_note TEXT)`,
  `CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY, city TEXT NOT NULL, kind TEXT NOT NULL, world TEXT NOT NULL DEFAULT 'gente',
    title TEXT NOT NULL, norm TEXT NOT NULL, what TEXT, why TEXT, tags TEXT NOT NULL DEFAULT '[]',
    start_date TEXT, end_date TEXT, hours TEXT, price TEXT, free INTEGER NOT NULL DEFAULT 0,
    venue TEXT, address TEXT, area TEXT, topic TEXT, url TEXT, lat REAL, lng REAL, image TEXT,
    source_url TEXT, source_name TEXT, quality REAL NOT NULL DEFAULT 0.5,
    enrich TEXT NOT NULL DEFAULT 'pending', origin TEXT NOT NULL DEFAULT 'auto', owner TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS items_city ON items(city)`,
  `CREATE INDEX IF NOT EXISTS items_enrich ON items(enrich)`,
  `CREATE TABLE IF NOT EXISTS links (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL, kind TEXT NOT NULL, url TEXT NOT NULL,
    title TEXT, author TEXT, snippet TEXT, image TEXT, ext_id TEXT, posted_at INTEGER, UNIQUE(item_id, url))`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, profile TEXT NOT NULL DEFAULT '{}', created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS marks (user_id TEXT NOT NULL, item_id TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER, PRIMARY KEY(user_id, item_id))`,
  `CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, meta TEXT, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS chat_user ON chat(user_id, id)`,
  `CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, item_ids TEXT NOT NULL, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, exp INTEGER)`,
  `CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, provider TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, provider))`,
];

let ready = false;
/** Crea le tabelle se mancano (una volta per avvio): niente passaggi manuali di migrazione. */
export async function ensureSchema(db: D1Database) {
  if (ready) return;
  await db.batch([...DDL.map((s) => db.prepare(s)), ...CITIES.map((c) => db.prepare('INSERT OR IGNORE INTO cities(id) VALUES (?)').bind(c.id))]);
  // colonne aggiunte dopo: se ci sono già, SQLite dà errore e lo ignoriamo
  await db.prepare('ALTER TABLE items ADD COLUMN image_credit TEXT').run().catch(() => {});
  ready = true;
}

/** Conta le chiamate ai servizi esterni e le salva tutte insieme alla fine. */
export class Meter {
  c: Record<string, number> = {};
  add(p: string, n = 1) { this.c[p] = (this.c[p] || 0) + n; }
  async flush(db: D1Database) {
    const day = new Date().toISOString().slice(0, 10);
    const st = Object.entries(this.c).filter(([, n]) => n > 0).map(([p, n]) =>
      db.prepare('INSERT INTO usage(day,provider,n) VALUES(?,?,?) ON CONFLICT(day,provider) DO UPDATE SET n=n+excluded.n').bind(day, p, n));
    this.c = {};
    if (st.length) await db.batch(st);
  }
}

export interface Budget { tavily: number; chat: number; month: Record<string, { n: number; d: number }> }

/** Quante ricerche possiamo ancora fare oggi senza sforare i piani gratuiti. */
export async function budget(env: Env): Promise<Budget> {
  const day = new Date().toISOString().slice(0, 10);
  const { results } = await env.DB.prepare('SELECT provider, SUM(n) AS n, SUM(CASE WHEN day=?1 THEN n ELSE 0 END) AS d FROM usage WHERE day>=?2 GROUP BY provider')
    .bind(day, day.slice(0, 8) + '01').all<{ provider: string; n: number; d: number }>();
  const m: Record<string, { n: number; d: number }> = {};
  for (const r of results) m[r.provider] = { n: r.n, d: r.d };
  const left = (cap: string | undefined, def: number, used: number) => Math.max(0, Number(cap || def) - used);
  return {
    tavily: Math.min(left(env.TAVILY_MONTHLY_CAP, 950, m.tavily?.n || 0), left(env.TAVILY_DAILY_CAP, 32, m.tavily?.d || 0)),
    chat: left(env.CHAT_DAILY_CAP, 200, m.chat?.d || 0),
    month: m,
  };
}

export async function kvGet<T>(db: D1Database, k: string): Promise<T | null> {
  const r = await db.prepare('SELECT v, exp FROM kv WHERE k=?').bind(k).first<{ v: string; exp: number | null }>();
  if (!r || (r.exp && r.exp < Date.now())) return null;
  try { return JSON.parse(r.v) as T; } catch { return null; }
}

export async function kvSet(db: D1Database, k: string, v: unknown, ttlSec?: number) {
  await db.prepare('INSERT INTO kv(k,v,exp) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, exp=excluded.exp')
    .bind(k, JSON.stringify(v), ttlSec ? Date.now() + ttlSec * 1000 : null).run();
}

export function rowToItem(r: any): Item {
  let tags: string[] = [];
  try { tags = JSON.parse(r.tags || '[]'); } catch { /* vuoto */ }
  return { ...r, tags };
}

export const emptyProfile = (): Profile => ({ w: {}, facts: [], base: {} });

export async function getProfile(db: D1Database, uid: string): Promise<Profile> {
  const r = await db.prepare('SELECT profile FROM users WHERE id=?').bind(uid).first<{ profile: string }>();
  try { return { ...emptyProfile(), ...(r ? JSON.parse(r.profile) : {}) }; } catch { return emptyProfile(); }
}

export function saveProfileStmt(db: D1Database, uid: string, p: Profile) {
  return db.prepare('INSERT INTO users(id,profile,created_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET profile=excluded.profile').bind(uid, JSON.stringify(p), Date.now());
}

const COLS = ['id', 'city', 'kind', 'world', 'title', 'norm', 'what', 'why', 'tags', 'start_date', 'end_date', 'hours', 'price', 'free', 'venue', 'address', 'area',
  'topic', 'url', 'lat', 'lng', 'image', 'image_credit', 'source_url', 'source_name', 'quality', 'enrich', 'origin', 'owner', 'created_at', 'updated_at'] as const;

export function insertItemStmt(db: D1Database, it: Item) {
  const v = COLS.map((c) => (c === 'tags' ? JSON.stringify(it.tags) : ((it as any)[c] ?? null)));
  return db.prepare(`INSERT OR IGNORE INTO items(${COLS.join(',')}) VALUES(${COLS.map(() => '?').join(',')})`).bind(...v);
}
