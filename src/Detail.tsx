import { useEffect, useState } from 'react';
import { api, type Item, type Link } from './api';
import { useApp, Icon, Photo, Spinner, Empty } from './ui';
import { kindOf, whenText, km, kmText, ago, mapsLink, photoCredit } from './lib';

export default function Detail({ id }: { id: string }) {
  const app = useApp();
  const [data, setData] = useState<{ item: Item; links: Link[] } | null>(null);
  const [err, setErr] = useState('');
  const [seeking, setSeeking] = useState(false);
  useEffect(() => {
    let live = true;
    api.item(id).then((d) => {
      if (!live) return;
      setData(d);
      if (d.item.enrich === 'lite') { // prima apertura: cerca adesso altri video e post su questa scheda
        setSeeking(true);
        api.social(id).then((r) => { if (live) setData({ item: { ...d.item, enrich: 'done' }, links: r.links }); }).catch(() => {}).finally(() => { if (live) setSeeking(false); });
      }
    }).catch((e) => setErr(e.message));
    return () => { live = false; };
  }, [id]);

  const it = data?.item;
  const mark = it ? (app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark) : null;
  const saved = mark === 'saved' || mark === 'more';
  return (
    <div className="sheet">
      <button className="sheet-back" onClick={app.back} aria-label="Indietro"><Icon n="back" /></button>
      {err && <Empty icon="🤷" title="Scheda non disponibile">{err}</Empty>}
      {!data && !err && <Spinner />}
      {it && (
        <>
          <Photo it={it} className="hero" slimIfEmpty />
          <div className="sheet-body">
            <DetailBody it={it} links={data!.links} loc={app.loc} seeking={seeking} />
          </div>
          <div className="sheet-bar">
            <button className={`btn ${saved ? 'primary' : ''}`} onClick={() => app.setMark(it, saved ? 'none' : 'saved')}><Icon n="heart" size={18} fill={saved} /> {saved ? 'Salvato' : 'Salva'}</button>
            <button className="btn" onClick={() => app.setMark(it, 'more')}><Icon n="spark" size={18} /> Altre così</button>
            <button className="btn" onClick={() => { app.setMark(it, 'dismissed'); app.back(); }} aria-label="Non mi interessa"><Icon n="x" size={18} /></button>
            <button className="btn" onClick={() => app.share({ ids: [it.id] }, it.title)} aria-label="Condividi"><Icon n="share" size={18} /></button>
          </div>
        </>
      )}
    </div>
  );
}

/** Il contenuto della scheda: usato anche nella pagina condivisa con gli amici. */
export function DetailBody({ it, links, loc, seeking }: { it: Item; links: Link[]; loc?: { lat: number; lng: number } | null; seeking?: boolean }) {
  const k = kindOf(it.kind);
  const today = new Date().toISOString().slice(0, 10);
  const when = whenText(it, today);
  const social = links.filter((l) => l.kind === 'tiktok' || l.kind === 'instagram');
  const culture = links.filter((l) => l.kind !== 'tiktok' && l.kind !== 'instagram');
  const dist = loc && it.lat != null && it.lng != null && km(loc, { lat: it.lat, lng: it.lng }) < 80 ? kmText(km(loc, { lat: it.lat, lng: it.lng })) + ' da te' : null;
  const full = it.start_date && it.end_date && it.start_date !== it.end_date ? `dal ${fmt(it.start_date)} al ${fmt(it.end_date)}` : it.start_date ? fmt(it.start_date) : it.end_date ? `fino al ${fmt(it.end_date)}` : null;
  const pc = photoCredit(it);
  return (
    <>
      {pc && <p className="photo-credit">{pc.u ? <a href={pc.u} target="_blank" rel="noreferrer">{pc.t}</a> : pc.t}</p>}
      <div className={`world w-${it.world}`}>{k.icon} {k.label} · {it.world === 'cultura' ? 'Cultura' : 'La gente'}</div>
      <h1>{it.title}</h1>
      {it.what && <p className="what big">{it.what}</p>}
      {it.why && <div className="whybox"><b>Perché vale</b><p>{it.why}</p></div>}

      <dl className="facts">
        {full && <div><dt>Quando</dt><dd>{full}{when && /oggi|domani|ultimo|in corso/.test(when) ? ` (${when})` : ''}</dd></div>}
        {it.hours && <div><dt>Orari</dt><dd>{it.hours}</dd></div>}
        {it.price && <div><dt>Prezzo</dt><dd>{it.price}</dd></div>}
        {(it.venue || it.address || it.area) && <div><dt>Dove</dt><dd>{[it.venue, it.address, it.area].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ')}</dd></div>}
        {dist && <div><dt>Distanza</dt><dd>{dist}</dd></div>}
        {it.source_url && <div><dt>Fonte</dt><dd><a href={it.source_url} target="_blank" rel="noreferrer">{it.source_name || 'apri'} <Icon n="ext" size={13} /></a></dd></div>}
      </dl>
      <div className="row">
        {(it.lat != null || it.address) && <a className="btn primary" href={mapsLink(it)} target="_blank" rel="noreferrer"><Icon n="nav" size={17} /> Portami lì</a>}
        {it.url && <a className={`btn ${it.kind === 'lettura' ? 'primary' : ''}`} href={it.url} target="_blank" rel="noreferrer">{it.kind === 'lettura' ? `Leggi su ${it.source_name || 'sito'}` : 'Sito ufficiale'} <Icon n="ext" size={15} /></a>}
      </div>

      {it.kind !== 'lettura' && (
        <section className="sec gente">
          <h3>Cosa dice la gente</h3>
          {social.map((l) => <Embed key={l.url} l={l} />)}
          {(seeking || it.enrich === 'pending') && <p className="hint">Sto cercando altri video e post recenti…</p>}
          {!seeking && it.enrich === 'done' && social.length === 0 && <p className="hint">Nessun video o post recente trovato nell'ultimo mese.</p>}
        </section>
      )}

      <section className="sec cultura" hidden={it.kind === 'lettura' && culture.length === 0}>
        <h3>Cultura</h3>
        {it.enrich === 'pending' && <p className="hint">Sto cercando enciclopedia, guide e libri.</p>}
        {it.enrich !== 'pending' && culture.length === 0 && <p className="hint">Niente da enciclopedia, guide o libri per questa scheda.</p>}
        {culture.map((l) => (
          <a key={l.url} className={`cult k-${l.kind}`} href={l.url} target="_blank" rel="noreferrer">
            {l.image && <img src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
            <div>
              <small>{l.kind === 'wikipedia' ? 'Wikipedia' : l.kind === 'guida' ? 'Guida di viaggio' : l.kind === 'libro' ? 'Libro' : 'Articolo'}</small>
              <b>{l.kind === 'guida' ? (l.title || '').replace('Wikivoyage — ', '') : l.title}</b>
              {l.kind === 'libro' ? <span>{[l.author, l.snippet].filter(Boolean).join(' · ')}</span> : l.snippet && <span>{l.snippet}</span>}
            </div>
          </a>
        ))}
      </section>
    </>
  );
}

const fmt = (s: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + 'T12:00:00Z'));

/** Video TikTok / post Instagram col player ufficiale: si carica solo quando lo tocchi. */
function Embed({ l }: { l: Link }) {
  const [open, setOpen] = useState(false);
  const tk = l.kind === 'tiktok';
  // indirizzi dei player ufficiali: quello di TikTok è lo stesso che restituisce il loro servizio oEmbed
  const src = tk ? `https://www.tiktok.com/player/v1/${l.ext_id}?description=1&music_info=1&rel=0` : `${l.url.replace(/\/$/, '')}/embed`;
  return (
    <div className="embed">
      {!open ? (
        <button className="embed-head" onClick={() => setOpen(true)}>
          <span className="embed-thumb">{l.image ? <img src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : null}<i><Icon n="play" size={18} fill /></i></span>
          <span className="embed-text">
            <small>{tk ? 'TikTok' : 'Instagram'}{l.author ? ` · ${l.author}` : ''}{l.posted_at ? ` · ${ago(l.posted_at)}` : ''}</small>
            <b>{l.title || l.snippet || 'Guarda'}</b>
          </span>
        </button>
      ) : (
        <>
          <iframe className={tk ? 'tk' : 'ig'} src={src} title={l.title || 'video'} allow="autoplay; encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen />
          <a className="embed-open" href={l.url} target="_blank" rel="noreferrer">Apri su {tk ? 'TikTok' : 'Instagram'} <Icon n="ext" size={13} /></a>
        </>
      )}
    </div>
  );
}
