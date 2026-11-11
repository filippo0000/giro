import { useEffect, useState } from 'react';
import { api, type Item } from './api';
import { useApp, Icon, Photo, Spinner, Empty } from './ui';
import { kindOf, whenText, mapsLink } from './lib';

export default function Saved() {
  const app = useApp();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.saved().then((r) => setItems(r.items)).catch((e) => setErr(e.message)); }, []);

  const today = new Date().toISOString().slice(0, 10);
  const list = (items || []).filter((it) => { const m = app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark; return m === 'saved' || m === 'more'; });
  const groups = app.config.cities.map((c) => ({ c, list: list.filter((i) => i.city === c.id) })).filter((g) => g.list.length);

  return (
    <div className="page">
      <header className="top slim">
        <div className="top-row">
          <h1 className="logo">Salvati</h1>
          {list.length > 0 && <button className="btn small" onClick={() => app.go('/mappa')}><Icon n="map" size={16} /> Mappa</button>}
          {list.length > 0 && <button className="btn small" onClick={() => app.share({}, 'La mia lista su Giro')}><Icon n="share" size={16} /> Condividi</button>}
        </div>
      </header>
      {err && <Empty icon="📡" title="Non riesco a caricare">{err}</Empty>}
      {!items && !err && <Spinner />}
      {items && list.length === 0 && <Empty icon="♥" title="Ancora niente di salvato">Tocca «Salva» sulle schede della bacheca: le ritrovi qui e sulla mappa, e l'assistente le usa per organizzarti le giornate.</Empty>}
      {groups.map(({ c, list }) => (
        <section key={c.id} className="group">
          <div className="group-head">
            <h2>{c.name} <small>{list.length}</small></h2>
            <button className="link" onClick={() => app.share({ city: c.id }, `La mia lista: ${c.name}`)}><Icon n="share" size={15} /> Condividi</button>
          </div>
          {list.map((it) => {
            const past = !!it.end_date && it.end_date < today;
            return (
              <div key={it.id} className={`rowitem ${past ? 'past' : ''}`}>
                <button className="rowitem-main" onClick={() => app.go(`/i/${it.id}`)}>
                  <Photo it={it} className="thumb" />
                  <span>
                    <small>{kindOf(it.kind).label}{it.area ? ` · ${it.area}` : ''}{past ? ' · finito' : whenText(it, today) ? ` · ${whenText(it, today)}` : ''}</small>
                    <b>{it.title}</b>
                    <em>{it.what}</em>
                  </span>
                </button>
                <a className="icon-btn go" href={mapsLink(it)} target="_blank" rel="noreferrer" aria-label="Portami lì con Google Maps"><Icon n="nav" size={20} /></a>
                <button className="icon-btn" aria-label="Togli dai salvati" onClick={() => app.setMark(it, 'none')}><Icon n="heart" fill size={20} /></button>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
