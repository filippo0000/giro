import { useEffect, useState } from 'react';
import { api, type Item, type Link } from './api';
import { Photo, Spinner, Empty } from './ui';
import { kindOf, whenText } from './lib';
import { DetailBody } from './Detail';

/** Pagina pubblica che vede l'amico quando apre il link: sola lettura, niente account. */
export default function SharePage({ id }: { id: string }) {
  const [data, setData] = useState<{ title: string; items: Item[]; links: Link[] } | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api.shared(id).then((d) => { setData(d); if (d.items.length === 1) setOpen(d.items[0].id); }).catch((e) => setErr(e.message)); }, [id]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="share-page">
      <header className="share-head"><a href="/" className="logo">Giro</a><span>cosa fare, dove andare</span></header>
      {err && <Empty icon="🤷" title="Link non valido">{err}</Empty>}
      {!data && !err && <Spinner />}
      {data && (
        <>
          {data.title && <h1 className="share-title">{data.title}</h1>}
          {data.items.map((it) => (
            <article key={it.id} className={`card w-${it.world}`}>
              {open === it.id ? (
                <>
                  <Photo it={it} className="card-photo" />
                  <div className="card-body"><DetailBody it={it} links={data.links.filter((l) => l.item_id === it.id)} /></div>
                </>
              ) : (
                <button className="rowitem-main pad" onClick={() => setOpen(it.id)}>
                  <Photo it={it} className="thumb" />
                  <span>
                    <small>{kindOf(it.kind).label}{it.area ? ` · ${it.area}` : ''}{whenText(it, today) ? ` · ${whenText(it, today)}` : ''}</small>
                    <b>{it.title}</b>
                    <em>{it.what}</em>
                  </span>
                </button>
              )}
            </article>
          ))}
          <a className="btn primary wide" href="/">Apri Giro</a>
        </>
      )}
    </div>
  );
}
