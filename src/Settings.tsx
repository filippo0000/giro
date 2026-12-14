import { useEffect, useState } from 'react';
import { api, local, type Profile, type Status } from './api';
import { useApp, Icon, Spinner } from './ui';
import { ago } from './lib';

export default function Settings() {
  const app = useApp();
  const [p, setP] = useState<Profile | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => {
    api.me().then((r) => { setP(r.profile); setName(r.profile.name || ''); }).catch((e) => app.toast(e.message));
    api.status().then(setSt).catch(() => {});
  };
  useEffect(load, []);

  const save = (b: Parameters<typeof api.saveMe>[0], msg: string) => api.saveMe(b).then((r) => { setP(r.profile); app.toast(msg); }).catch((e) => app.toast(e.message));
  const refresh = (id: string) => { setBusy(id); api.refresh(id).then((r) => { app.toast(r.log[0] || 'Fatto'); load(); }).catch((e) => app.toast(e.message)).finally(() => setBusy('')); };
  const tastes = p ? Object.entries(p.w).filter(([k]) => !k.includes(':')).sort((a, b) => b[1] - a[1]) : [];
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;

  return (
    <div className="page">
      <header className="top slim"><div className="top-row"><button className="icon-btn" onClick={() => app.go('/')} aria-label="Indietro"><Icon n="back" /></button><h1 className="logo">Impostazioni</h1></div></header>
      {!p ? <Spinner /> : (
        <div className="settings">
          <section>
            <h3>Come ti chiami</h3>
            <div className="row"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Il tuo nome" /><button className="btn" onClick={() => save({ name }, 'Salvato')}>Salva</button></div>
          </section>

          {!standalone && (
            <section className="tip">
              <h3>Metti Giro sulla schermata Home</h3>
              <p>Su iPhone: apri questa pagina in Safari, tocca <b>Condividi</b> (il quadrato con la freccia) e poi <b>Aggiungi alla schermata Home</b>. Si apre come una vera app.</p>
            </section>
          )}

          <section>
            <h3>La tua posizione</h3>
            <p className="hint">Serve solo per mostrarti le distanze e dire all'assistente dove sei. {app.loc ? 'Attiva.' : 'Non attiva.'}</p>
            <button className="btn" onClick={app.askLoc}><Icon n="locate" size={17} /> {app.loc ? 'Aggiorna posizione' : 'Usa la mia posizione'}</button>
          </section>

          <section>
            <h3>Cosa so dei tuoi gusti</h3>
            {tastes.length === 0 && p.facts.length === 0 && <p className="hint">Ancora niente. Salva o scarta qualche scheda, oppure raccontalo all'assistente.</p>}
            <div className="tastes">{tastes.map(([k, v]) => <span key={k} className={v > 0 ? 'up' : 'down'}>{v > 0 ? '♥' : '✕'} {k}</span>)}</div>
            {p.facts.map((f, i) => (
              <div key={i} className="fact"><span>{f}</span><button className="icon-btn" aria-label="Dimentica" onClick={() => save({ facts: p.facts.filter((_, j) => j !== i) }, 'Dimenticato')}><Icon n="x" size={16} /></button></div>
            ))}
            {Object.entries(p.base).map(([c, b]) => <div key={c} className="fact"><span>Punto di partenza a {app.config.cities.find((x) => x.id === c)?.name}: {b.label}</span></div>)}
            {tastes.length > 0 && <button className="link" onClick={() => { if (confirm('Azzero quello che ho imparato da salvataggi e scarti?')) save({ resetTastes: true }, 'Gusti azzerati'); }}>Azzera i gusti imparati</button>}
          </section>

          <section>
            <h3>Aggiornamento della bacheca</h3>
            <p className="hint">Londra e Milano ogni giorno, la Toscana ogni 2-3 giorni. Da solo, un passo ogni 20 minuti.</p>
            {st ? (
              <>
                {st.cities.map((c) => (
                  <div key={c.id} className="fact">
                    <span><b>{c.name}</b> · {c.n || 0} schede · {c.last_at ? `aggiornata ${ago(c.last_at)}` : 'mai aggiornata'}{c.last_note ? <small> — {c.last_note}</small> : null}</span>
                    <button className="btn small" disabled={!!busy} onClick={() => refresh(c.id)}>{busy === c.id ? '…' : 'Ora'}</button>
                  </div>
                ))}
                <p className="hint">
                  Schede ancora da completare: {st.pending}. Ricerche di questo mese: Tavily {st.usage.tavily?.n || 0}, Serper {st.usage.serper?.n || 0}, messaggi al modello {st.usage.gemini?.n || 0}.
                  Oggi restano {st.left.tavily} ricerche. Modello: {st.model}.
                  {(!st.keys.gemini || !st.keys.tavily) && <b> Attenzione: manca una chiave sul server ({!st.keys.gemini ? 'Gemini ' : ''}{!st.keys.tavily ? 'Tavily' : ''}).</b>}
                </p>
              </>
            ) : <Spinner />}
          </section>

          <section>
            <h3>Privacy e dati</h3>
            <p className="hint">Giro non usa cookie né statistiche. I tuoi gusti, i salvati e la chat stanno sul server finché non li cancelli.</p>
            <button className="link" onClick={() => app.go('/privacy')}>Leggi l'informativa privacy</button>
            <button className="link danger" onClick={() => {
              if (!confirm('Cancello per sempre nome, gusti, salvati, chat e liste condivise? Non si può annullare.')) return;
              api.deleteMe().then(() => { local.set('giro.uid', ''); app.toast('Dati cancellati'); setTimeout(() => location.assign('/'), 800); }).catch((e) => app.toast(e.message));
            }}>Elimina i miei dati</button>
          </section>

          {app.config.pass && <section><button className="link" onClick={() => { local.set('giro.pass', ''); location.reload(); }}>Cambia codice d'ingresso</button></section>}
        </div>
      )}
    </div>
  );
}
