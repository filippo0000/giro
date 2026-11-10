// Impara i gusti. Metodo semplice e trasparente (content-based): ogni scheda ha delle etichette
// (argomenti, tipo, mondo); salvare / scartare / "altre così" alza o abbassa il peso di quelle etichette.
import type { Item, Profile } from './types';
import { addDays } from './util';

export type Mark = 'saved' | 'dismissed' | 'more' | 'none';
const DELTA: Record<string, number> = { saved: 1, more: 1.6, dismissed: -1, none: 0 };

export const feats = (it: Item): string[] => [...it.tags, 'k:' + it.kind, 'w:' + it.world];

export function learn(p: Profile, it: Item, next: Mark, prev: Mark = 'none') {
  const d = DELTA[next] - DELTA[prev];
  if (!d) return;
  for (const f of feats(it)) {
    const v = Math.max(-4, Math.min(6, (p.w[f] || 0) + d));
    if (Math.abs(v) < 0.01) delete p.w[f]; else p.w[f] = Math.round(v * 100) / 100;
  }
}

export interface Social { tiktok: number; instagram: number; culture: number; last: number }

export function scoreItem(it: Item, p: Profile, soc: Social | undefined, today: string, now: number): { s: number; reason: string | null } {
  let s = it.quality * 2;
  const f = feats(it);
  let taste = 0;
  for (const x of f) taste += p.w[x] || 0;
  s += (0.55 * taste) / Math.sqrt(f.length || 1);
  // urgenza: quello che sta per finire sale
  if (it.end_date) { if (it.end_date <= addDays(today, 3)) s += 0.8; else if (it.end_date <= addDays(today, 10)) s += 0.4; }
  if (it.start_date) {
    if (it.start_date >= today && it.start_date <= addDays(today, 4)) s += 0.5; // comincia in questi giorni
    else if (it.start_date > addDays(today, 21)) s -= 0.5;
  }
  if (soc) {
    s += Math.min(soc.tiktok + soc.instagram, 4) * 0.12 + Math.min(soc.culture, 3) * 0.1;
    if (soc.last && now - soc.last < 7 * 86400000) s += 0.3; // se ne parla in questi giorni
  }
  const ageDays = (now - it.created_at) / 86400000;
  s += ageDays < 2 ? 0.5 : -Math.min(0.6, ageDays * 0.02);
  if (it.origin === 'user') s += 1;
  const liked = it.tags.filter((t) => (p.w[t] || 0) >= 1).sort((a, b) => p.w[b] - p.w[a]).slice(0, 2);
  return { s, reason: liked.length ? `Ti piace: ${liked.join(', ')}` : null };
}

/** Ordina per punteggio ma evita tre schede di fila dello stesso tipo. */
export function diversify<T extends { kind: string; score: number }>(list: T[]): T[] {
  const pool = [...list].sort((a, b) => b.score - a.score);
  const out: T[] = [];
  while (pool.length) {
    const n = out.length;
    let i = pool.findIndex((x) => !(n >= 2 && out[n - 1].kind === x.kind && out[n - 2].kind === x.kind));
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}
