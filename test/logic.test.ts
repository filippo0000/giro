import { describe, it, expect } from 'vitest';
import { tiktokInfo, instaInfo, sameThing, coverage, weekendOf, addDays, norm, haversineKm, sourceName } from '../worker/util';
import { learn, scoreItem, diversify } from '../worker/recommender';
import type { Item, Profile } from '../worker/types';

const item = (o: Partial<Item> = {}): Item => ({
  id: 'a', city: 'londra', kind: 'mostra', world: 'cultura', title: 'Prova', norm: 'prova', what: 'x', why: null, tags: ['arte', 'storia'],
  start_date: null, end_date: null, hours: null, price: null, free: 0, venue: null, address: null, area: null, topic: null, url: null, lat: null, lng: null,
  image: null, source_url: null, source_name: null, quality: 0.5, enrich: 'done', origin: 'auto', owner: null, created_at: Date.now(), updated_at: Date.now(), ...o,
});

describe('link social', () => {
  it('ricava la data di un video TikTok dal suo id', () => {
    const secs = Math.floor(Date.UTC(2026, 10, 8, 12) / 1000);
    const id = (BigInt(secs) << 32n) + 12345n;
    const r = tiktokInfo(`https://www.tiktok.com/@some.user/video/${id}?lang=en`);
    expect(r).toEqual({ id: String(id), user: 'some.user', ts: secs * 1000 });
  });
  it('ignora link TikTok che non sono video', () => {
    expect(tiktokInfo('https://www.tiktok.com/@user')).toBeNull();
    expect(tiktokInfo('https://www.tiktok.com/discover/london')).toBeNull();
  });
  it('riconosce post e reel di Instagram', () => {
    expect(instaInfo('https://www.instagram.com/p/DAbCdEfGhIj/')?.type).toBe('p');
    expect(instaInfo('https://www.instagram.com/someone/reel/DAbCdEfGhIj/')?.type).toBe('reel');
    expect(instaInfo('https://www.instagram.com/someone/')).toBeNull();
  });
  it('ricava la data di un post Instagram dal codice', () => {
    const ms = Date.UTC(2026, 10, 5);
    let id = BigInt(ms - 1314220021721) << 23n;
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let code = '';
    while (id > 0n) { code = A[Number(id % 64n)] + code; id /= 64n; }
    expect(instaInfo(`https://www.instagram.com/p/${code}/`)?.ts).toBe(ms);
  });
});

describe('testi', () => {
  it('riconosce i doppioni', () => {
    expect(sameThing('Winter Wonderland', 'Hyde Park Winter Wonderland 2026')).toBe(true);
    expect(sameThing('Van Eyck: The Portraits', 'Van Eyck — the portraits')).toBe(true);
    expect(sameThing('Tate Modern', 'Tate Britain')).toBe(false);
  });
  it('misura quanto un testo parla di un titolo', () => {
    expect(coverage('Christmas at Kew', 'the lights at kew gardens this christmas are magical')).toBe(1);
    expect(coverage('Christmas at Kew', 'best pubs in london')).toBe(0);
  });
  it('toglie accenti e punteggiatura', () => expect(norm('Caffè  dell’Università!')).toBe('caffe dell universita'));
  it('dà un nome leggibile alle fonti', () => {
    expect(sourceName('https://www.timeout.com/london/things-to-do')).toBe('Time Out');
    expect(sourceName('https://www.arezzonotizie.it/eventi/')).toBe('ArezzoNotizie');
  });
});

describe('date e distanze', () => {
  it('trova il prossimo weekend', () => {
    expect(weekendOf('2026-11-10')).toEqual(['2026-11-14', '2026-11-15']); // martedì
    expect(weekendOf('2026-11-14')).toEqual(['2026-11-14', '2026-11-15']); // sabato
    expect(weekendOf('2026-11-15')).toEqual(['2026-11-15', '2026-11-15']); // domenica
  });
  it('somma i giorni a cavallo del mese', () => expect(addDays('2026-11-29', 3)).toBe('2026-12-02'));
  it('calcola la distanza Londra–Milano', () => {
    const km = haversineKm({ lat: 51.5074, lng: -0.1278 }, { lat: 45.4642, lng: 9.19 });
    expect(km).toBeGreaterThan(940);
    expect(km).toBeLessThan(980);
  });
});

describe('gusti', () => {
  const blank = (): Profile => ({ w: {}, facts: [], base: {} });
  it('salvare alza il punteggio delle schede simili, scartare lo abbassa', () => {
    const today = '2026-11-10', now = Date.now();
    const p = blank();
    const base = scoreItem(item(), p, undefined, today, now).s;
    learn(p, item(), 'saved');
    const liked = scoreItem(item({ id: 'b' }), p, undefined, today, now);
    expect(liked.s).toBeGreaterThan(base);
    expect(liked.reason).toContain('arte');
    learn(p, item(), 'dismissed', 'saved');
    expect(scoreItem(item({ id: 'b' }), p, undefined, today, now).s).toBeLessThan(base);
  });
  it('togliere un salvataggio riporta tutto a zero', () => {
    const p = blank();
    learn(p, item(), 'saved');
    learn(p, item(), 'none', 'saved');
    expect(p.w).toEqual({});
  });
  it('quello che sta per finire sale in alto', () => {
    const p = blank(), now = Date.now();
    expect(scoreItem(item({ end_date: '2026-11-11' }), p, undefined, '2026-11-10', now).s).toBeGreaterThan(scoreItem(item({ end_date: '2027-03-01' }), p, undefined, '2026-11-10', now).s);
  });
  it('non mette tre schede dello stesso tipo di fila', () => {
    const list = [5, 4, 3, 2, 1].map((s, i) => ({ kind: i < 4 ? 'mostra' : 'locale', score: s }));
    const out = diversify(list);
    expect(out.map((x) => x.kind).slice(0, 3)).toEqual(['mostra', 'mostra', 'locale']);
    expect(out).toHaveLength(5);
  });
});

import { photoCredit } from '../src/lib';

describe('credito delle foto', () => {
  const base = { url: 'https://www.timeout.com/london/x', source_url: null, source_name: 'Time Out' };
  it('usa il credito salvato', () => {
    expect(photoCredit({ ...base, image: 'https://a.b/c.jpg', image_credit: JSON.stringify({ t: 'Foto: Mario · CC BY-SA 4.0 · Wikimedia Commons', u: 'https://commons.wikimedia.org/wiki/File:X.jpg' }) }))
      .toEqual({ t: 'Foto: Mario · CC BY-SA 4.0 · Wikimedia Commons', u: 'https://commons.wikimedia.org/wiki/File:X.jpg' });
  });
  it('schede vecchie: ricava la pagina Commons dalla foto', () => {
    expect(photoCredit({ ...base, image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Big_Ben.jpg/900px-Big_Ben.jpg' }))
      .toEqual({ t: 'Foto: Wikimedia Commons', u: 'https://commons.wikimedia.org/wiki/File:Big_Ben.jpg' });
  });
  it('schede vecchie: foto di un sito → nome del sito e link', () => {
    expect(photoCredit({ ...base, image: 'https://media.timeout.com/img.jpg' })).toEqual({ t: 'Foto: Time Out', u: 'https://www.timeout.com/london/x' });
  });
  it('niente foto, niente credito', () => {
    expect(photoCredit({ ...base, image: null })).toBeNull();
  });
});
