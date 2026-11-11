import type { Env, Item, Profile } from './types';
import { cityOf } from './cities';
import { rowToItem } from './db';
import { scoreItem, diversify, type Social } from './recommender';
import { todayIn, addDays, weekendOf } from './util';

export interface FeedItem extends Item { mark: string | null; score: number; reason: string | null; social: Social }

const NOSOC: Social = { tiktok: 0, instagram: 0, culture: 0, last: 0 };

export async function socialCounts(db: D1Database, where: string, arg: string): Promise<Map<string, Social>> {
  const { results } = await db.prepare(`SELECT l.item_id AS id, l.kind AS kind, COUNT(*) AS c, MAX(l.posted_at) AS last FROM links l JOIN items i ON i.id=l.item_id WHERE ${where} GROUP BY l.item_id, l.kind`)
    .bind(arg).all<{ id: string; kind: string; c: number; last: number | null }>();
  const m = new Map<string, Social>();
  for (const r of results) {
    const s = m.get(r.id) || { ...NOSOC };
    if (r.kind === 'tiktok') s.tiktok += r.c; else if (r.kind === 'instagram') s.instagram += r.c; else s.culture += r.c;
    if ((r.kind === 'tiktok' || r.kind === 'instagram') && r.last) s.last = Math.max(s.last, r.last);
    m.set(r.id, s);
  }
  return m;
}

/** La bacheca di una città per un utente: niente scaduti, niente scartati, ordinata sui suoi gusti. */
export async function loadFeed(env: Env, uid: string, profile: Profile, cityId: string, when: string, world: string): Promise<FeedItem[]> {
  const city = cityOf(cityId);
  const today = todayIn(city.tz);
  const { results } = await env.DB.prepare(
    `SELECT i.*, m.state AS mark FROM items i LEFT JOIN marks m ON m.item_id=i.id AND m.user_id=?1
     WHERE i.city=?2 AND (CASE WHEN i.end_date IS NOT NULL THEN i.end_date >= ?3 WHEN i.start_date IS NOT NULL THEN i.start_date >= ?4 ELSE 1 END)
       AND (i.origin='auto' OR i.owner=?1) AND (m.state IS NULL OR m.state!='dismissed') LIMIT 400`).bind(uid, city.id, today, addDays(today, -30)).all<any>();
  const soc = await socialCounts(env.DB, 'i.city=?', city.id);
  let range: [string, string] | null = null;
  if (when === 'oggi') range = [today, today];
  else if (when === 'weekend') range = weekendOf(today);
  else if (when === 'settimana') range = [today, addDays(today, 7)];
  const now = Date.now();
  const list: FeedItem[] = [];
  for (const r of results) {
    const it = rowToItem(r) as FeedItem;
    if (world === 'gente' && it.world !== 'gente') continue;
    if (world === 'cultura' && it.world !== 'cultura') continue;
    if (range) {
      const s = it.start_date || '0000-00-00', e = it.end_date || (it.start_date ? addDays(it.start_date, 30) : '9999-12-31');
      if (!(s <= range[1] && e >= range[0])) continue;
    }
    it.mark = r.mark || null;
    it.social = soc.get(it.id) || { ...NOSOC };
    const sc = scoreItem(it, profile, it.social, today, now);
    it.score = sc.s + (range && (it.start_date || it.end_date) ? 0.6 : 0);
    it.reason = sc.reason;
    list.push(it);
  }
  return diversify(list).slice(0, 150);
}

export async function loadSaved(env: Env, uid: string): Promise<FeedItem[]> {
  const { results } = await env.DB.prepare(
    `SELECT i.*, m.state AS mark FROM marks m JOIN items i ON i.id=m.item_id WHERE m.user_id=? AND m.state IN ('saved','more') ORDER BY m.created_at DESC LIMIT 200`).bind(uid).all<any>();
  if (!results.length) return [];
  const soc = await socialCounts(env.DB, "i.id IN (SELECT item_id FROM marks WHERE user_id=? AND state IN ('saved','more'))", uid);
  return results.map((r) => ({ ...(rowToItem(r) as FeedItem), mark: r.mark, score: 0, reason: null, social: soc.get(r.id) || { ...NOSOC } }));
}
