import { useEffect, useState } from 'react';
import { api, type Feed as FeedData, type Item } from './api';
import { useApp, Icon, Photo, Spinner, Empty } from './ui';
import { kindOf, whenText, endsSoon, km, kmText, weatherIcon, ago } from './lib';

const cache = new Map<string, FeedData>();
const WHEN = [['tutto', 'Tutto'], ['oggi', 'Oggi'], ['weekend', 'Weekend'], ['settimana', '7 giorni']];
const WORLD = [['tutti', 'Tutto'], ['gente', 'La gente'], ['cultura', 'Cultura']];

export default function Feed() {
  const app = useApp();
  const [when, setWhen] = useState('tutto');
  const [world, setWorld] = useState('tutti');
  const key = `${app.city.id}|${when}|${world}`;
  const [data, setData] = useState<FeedData | null>(cache.get(key) || null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [tickN, setTickN] = useState(0);

  useEffect(() => {
    let live = true;
    setData(cache.get(key) || null);
    setErr('');
    api.feed(app.city.id, when, world).then((d) => { cache.set(key, d); if (live) setData(d); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [key, tickN]);

  const refresh = () => {
    setBusy(true);
    api.refresh(app.city.id).then(() => { cache.clear(); setTickN((n) => n + 1); app.toast('Bacheca aggiornata'); }).catch((e) => app.toast(e.message)).finally(() => setBusy(false));
  };

  const items = (data?.items || []).filter((it) => (app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark) !== 'dismissed');
  const from = app.loc && km(app.loc, app.city) < 80 ? { ...app.loc, label: 'da te' } : data?.base ? { ...data.base, label: `da ${data.base.label}` } : null;
  const w = data?.weather?.[0];

  return (
    <div className="page">
      <header className="top">
        <div className="top-row">
          <h1 className="logo">Giro</h1>
          {w && <span className="meteo" title="Meteo di oggi">{weatherIcon(w.code)} {w.tmin}°/{w.tmax}°</span>}
          <button className="icon-btn" onClick={() => app.go('/impostazioni')} aria-label="Impostazioni"><Icon n="gear" /></button>
        </div>
        <div className="chips scroll-x">
          {app.config.cities.map((c) => (
            <button key={c.id} className={`chip ${c.id === app.city.id ? 'on' : ''}`} onClick={() => app.setCity(c.id)}>{c.name}</button>
          ))}
        </div>
        <div className="filters">
          <div className="seg">{WORLD.map(([v, l]) => <button key={v} className={`${world === v ? 'on' : ''} w-${v}`} onClick={() => setWorld(v)}>{l}</button>)}</div>
          <div className="chips scroll-x small">{WHEN.map(([v, l]) => <button key={v} className={`chip ${when === v ? 'on' : ''}`} onClick={() => setWhen(v)}>{l}</button>)}</div>
        </div>
      </header>

      {err && !data && <Empty icon="📡" title="Non riesco a caricare">{err}</Empty>}
      {!data && !err && <Spinner label="Carico la bacheca…" />}
      {data && items.length === 0 && (
        <Empty icon="🧭" title={when === 'tutto' && world === 'tutti' ? `La bacheca di ${app.city.name} è ancora vuota` : 'Niente con questi filtri'}>
          {when === 'tutto' && world === 'tutti'
            ? <><p>Si riempie da sola ogni giorno. Vuoi riempirla subito? Ci vuole circa un minuto.</p><button className="btn primary" disabled={busy} onClick={refresh}>{busy ? 'Sto cercando…' : 'Cerca adesso'}</button></>
            : <p>Prova a togliere un filtro.</p>}
        </Empty>
      )}
      <div className="cards">
        {items.map((it) => <Card key={it.id} it={it} today={data!.today} from={from} />)}
      </div>
      {data && items.length > 0 && (
        <footer className="foot">
          {data.updated ? `Aggiornata ${ago(data.updated)}` : ''}
          <button className="link" disabled={busy} onClick={refresh}><Icon n="refresh" size={15} /> {busy ? 'Sto cercando…' : 'Cerca novità adesso'}</button>
        </footer>
      )}
      {data && data.weather.length > 0 && (
        <p className="credits">Meteo: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a> (CC BY 4.0)</p>
      )}
    </div>
  );
}

export function Card({ it, today, from, readonly }: { it: Item; today: string; from?: { lat: number; lng: number; label: string } | null; readonly?: boolean }) {
  const app = useApp();
  const mark = !readonly && app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark;
  const saved = mark === 'saved' || mark === 'more';
  const when = whenText(it, today);
  const dist = from && it.lat != null && it.lng != null ? `${kmText(km(from, { lat: it.lat, lng: it.lng }))} ${from.label}` : null;
  const k = kindOf(it.kind);
  const s = it.social;
  const open = () => { if (!readonly) app.go(`/i/${it.id}`); };
  return (
    <article className={`card w-${it.world}`}>
      <div className="card-hit" onClick={open} role={readonly ? undefined : 'button'}>
        <Photo it={it} className="card-photo" slimIfEmpty />
        <div className="badges">
          <span className="badge">{k.icon} {k.label}</span>
          {when && <span className={`badge ${endsSoon(it, today) ? 'hot' : ''}`}>{when}</span>}
        </div>
        <div className="card-body">
          <div className="world">{it.world === 'cultura' ? 'Cultura' : 'La gente'}{it.area ? ` · ${it.area}` : ''}</div>
          <h2>{it.title}</h2>
          {it.what && <p className="what">{it.what}</p>}
          {it.why && <p className="why">{it.why}</p>}
          <div className="meta">
            {it.hours && <span><Icon n="clock" size={14} /> {it.hours}</span>}
            {it.price && <span><Icon n="tag" size={14} /> {it.price}</span>}
            {dist && <span><Icon n="pin" size={14} /> {dist}</span>}
          </div>
          <div className="proof">
            {!!s?.tiktok && <span className="pill gente"><Icon n="play" size={11} fill /> {s.tiktok} TikTok{s.last ? ` · ${ago(s.last)}` : ''}</span>}
            {!!s?.instagram && <span className="pill gente">{s.instagram} Instagram</span>}
            {!!s?.culture && <span className="pill cultura">📖 {s.culture} {s.culture === 1 ? 'fonte culturale' : 'fonti culturali'}</span>}
            {it.source_name && <span className="src">da {it.source_name}</span>}
          </div>
          {it.reason && !readonly && <div className="reason">✦ {it.reason}</div>}
        </div>
      </div>
      {!readonly && (
        <div className="actions">
          <button className={saved ? 'on' : ''} onClick={() => app.setMark(it, saved ? 'none' : 'saved')}><Icon n="heart" size={19} fill={saved} /> {saved ? 'Salvato' : 'Salva'}</button>
          <button className={mark === 'more' ? 'on' : ''} onClick={() => app.setMark(it, 'more')}><Icon n="spark" size={19} /> Altre così</button>
          <button onClick={() => app.setMark(it, 'dismissed')}><Icon n="x" size={19} /> No</button>
          <button onClick={() => app.share({ ids: [it.id] }, it.title)} aria-label="Condividi"><Icon n="share" size={19} /></button>
        </div>
      )}
    </article>
  );
}
