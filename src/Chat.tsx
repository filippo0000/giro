import { useEffect, useRef, useState } from 'react';
import { api, type Msg, type Plan } from './api';
import { useApp, Icon, Photo } from './ui';

let memo: Msg[] | null = null;
const TIPS = ['Organizzami domani', 'Ho due ore libere, cosa faccio?', 'Cosa c\'è di nuovo questa settimana?', 'Ti dico cosa mi piace'];

export default function Chat() {
  const app = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(memo || []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (!memo) api.history().then((r) => { memo = r.messages; setMsgs(r.messages); }).catch(() => {}); }, []);
  useEffect(() => { memo = msgs; end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);

  const send = (t: string) => {
    const message = t.trim();
    if (!message || busy) return;
    setText('');
    setBusy(true);
    setMsgs((m) => [...m, { role: 'user', content: message }]);
    api.chat(message, app.city.id, app.loc)
      .then((r) => setMsgs((m) => [...m, { role: 'assistant', content: r.reply, meta: r.meta }]))
      .catch((e) => setMsgs((m) => [...m, { role: 'assistant', content: `Non ci sono riuscito: ${e.message}. Riprova tra un attimo.` }]))
      .finally(() => setBusy(false));
  };

  return (
    <div className="page chat-page">
      <header className="top slim">
        <div className="top-row">
          <h1 className="logo">Assistente</h1>
          <span className="meteo">{app.city.name}</span>
          {msgs.length > 0 && <button className="icon-btn" aria-label="Cancella conversazione" onClick={() => { if (confirm('Cancello la conversazione? I tuoi gusti e i salvati restano.')) api.clearChat().then(() => setMsgs([])).catch((e) => app.toast(e.message)); }}><Icon n="trash" size={19} /></button>}
        </div>
      </header>
      <div className="msgs">
        {msgs.length === 0 && (
          <div className="hello">
            <div className="empty-icon">👋</div>
            <h3>Dimmi cosa ti va</h3>
            <p>Conosco la tua lista, la bacheca di {app.city.name} e il meteo. Raccontami i tuoi gusti, dove alloggi, o chiedimi di organizzarti la giornata.</p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="bubble">{rich(m.content)}</div>
            {m.meta?.done?.map((d, j) => <div key={j} className="done">✓ {d}</div>)}
            {m.meta?.plan && <PlanCard plan={m.meta.plan} />}
            {!!m.meta?.show?.length && (
              <div className="shows scroll-x">
                {m.meta.show.map((s) => (
                  <button key={s.id} className="show" onClick={() => app.go(`/i/${s.id}`)}>
                    <Photo it={s} className="thumb" />
                    <b>{s.title}</b>
                    {s.area && <small>{s.area}</small>}
                  </button>
                ))}
              </div>
            )}
            {!!m.meta?.sources?.length && <div className="sources">Fonti: {m.meta.sources.map((s, j) => <a key={j} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</div>}
          </div>
        ))}
        {busy && <div className="msg assistant"><div className="bubble typing"><i /><i /><i /></div></div>}
        <div ref={end} />
      </div>
      {msgs.length === 0 && <div className="chips scroll-x tips">{TIPS.map((t) => <button key={t} className="chip" onClick={() => send(t)}>{t}</button>)}</div>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea value={text} rows={1} placeholder="Scrivi all'assistente…" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
        <button className="send" disabled={!text.trim() || busy} aria-label="Invia"><Icon n="send" size={19} /></button>
      </form>
    </div>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const app = useApp();
  const mappable = plan.stops.filter((s) => s.lat != null).length >= 1;
  return (
    <div className="plan">
      <div className="plan-head"><b>{plan.title}</b>{plan.day && <small>{niceDay(plan.day)}</small>}</div>
      <ol>
        {plan.stops.map((s, i) => (
          <li key={i}>
            {s.leg && <div className="leg">{s.leg}</div>}
            <div className="stop" onClick={() => s.item_id && app.go(`/i/${s.item_id}`)} role={s.item_id ? 'button' : undefined}>
              <time>{s.start}{s.end ? `–${s.end}` : ''}</time>
              <div><b className={s.item_id ? 'linked' : ''}>{s.title}</b>{s.note && <span>{s.note}</span>}</div>
            </div>
          </li>
        ))}
      </ol>
      {mappable && <button className="btn" onClick={() => { app.setPlan(plan); app.go('/mappa'); }}><Icon n="map" size={17} /> Vedi sulla mappa</button>}
    </div>
  );
}

const niceDay = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T12:00:00Z')) : s);

/** Testo con **grassetto** e a capo, senza interpretare HTML. */
function rich(s: string) {
  return s.split('\n').map((ln, i) => (
    <p key={i}>{ln.split(/(\*\*[^*]+\*\*)/g).map((part, j) => (part.startsWith('**') && part.endsWith('**') ? <b key={j}>{part.slice(2, -2)}</b> : part))}</p>
  ));
}
