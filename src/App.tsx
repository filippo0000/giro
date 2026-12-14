import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, local, type Config, type Item, type Plan } from './api';
import { Ctx, Icon, Spinner, type AppCtx } from './ui';
import { shareLink } from './lib';
import Feed from './Feed';
import Detail from './Detail';
import MapPage from './MapPage';
import Chat from './Chat';
import Saved from './Saved';
import Settings from './Settings';
import SharePage from './SharePage';
import Privacy from './Privacy';

const TABS = [
  { path: '/', label: 'Bacheca', icon: 'board' },
  { path: '/mappa', label: 'Mappa', icon: 'map' },
  { path: '/assistente', label: 'Assistente', icon: 'chat' },
  { path: '/salvati', label: 'Salvati', icon: 'heart' },
];
const isTab = (p: string) => TABS.some((t) => t.path === p) || p === '/impostazioni';

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const [tab, setTab] = useState(isTab(location.pathname) ? location.pathname : '/');
  const [config, setConfig] = useState<Config | null>(null);
  const [err, setErr] = useState('');
  const [needPass, setNeedPass] = useState(false);
  const [cityId, setCityId] = useState(local.get('giro.city') || 'londra');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [marks, setMarks] = useState<Record<string, string | null>>({});
  const [toastMsg, setToastMsg] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const depth = useRef(0);
  const toastTimer = useRef(0);

  const load = useCallback(() => {
    setErr('');
    api.config().then((c) => { setConfig(c); if (c.pass && !local.get('giro.pass')) setNeedPass(true); }).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    const onPop = () => { const p = location.pathname; depth.current = Math.max(0, depth.current - 1); setPath(p); if (isTab(p)) setTab(p); };
    const onPass = () => setNeedPass(true);
    window.addEventListener('popstate', onPop);
    window.addEventListener('giro-pass', onPass);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('giro-pass', onPass); };
  }, []);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200);
  }, []);

  const askLoc = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }); local.set('giro.loc', '1'); },
      () => { local.set('giro.loc', '0'); },
      { enableHighAccuracy: false, maximumAge: 120000, timeout: 10000 },
    );
  }, []);
  useEffect(() => { if (local.get('giro.loc') === '1') askLoc(); }, [askLoc]);

  const ctx = useMemo<AppCtx | null>(() => {
    if (!config) return null;
    const go = (p: string) => {
      if (p === location.pathname) return;
      history.pushState(null, '', p);
      depth.current++;
      setPath(p);
      if (isTab(p)) setTab(p);
      else if (p.startsWith('/s/')) window.scrollTo(0, 0);
    };
    return {
      config,
      city: config.cities.find((c) => c.id === cityId) || config.cities[0],
      setCity: (id) => { setCityId(id); local.set('giro.city', id); },
      loc, askLoc, toast, go,
      back: () => { if (depth.current > 0) history.back(); else { history.replaceState(null, '', tab); setPath(tab); } },
      marks,
      setMark: (it: Item, state: string) => {
        const prev = marks[it.id] !== undefined ? marks[it.id] : it.mark || null;
        setMarks((m) => ({ ...m, [it.id]: state === 'none' ? null : state }));
        api.mark(it.id, state).then((r) => {
          if (state === 'saved') toast('Salvato ♥');
          else if (state === 'dismissed') toast('Ok, non te lo mostro più');
          else if (state === 'more') toast(r.queued ? 'Cerco altre cose così: arrivano in bacheca tra poco ✨' : 'Salvato ✨');
        }).catch((e) => { setMarks((m) => ({ ...m, [it.id]: prev })); toast(e.message); });
      },
      share: (b, title) => {
        api.share(b).then((r) => shareLink(r.path, title)).then((res) => toast(res === 'copied' ? 'Link copiato: incollalo dove vuoi' : res === 'failed' ? 'Non riesco a condividere da qui' : 'Fatto')).catch((e) => toast(e.message));
      },
      plan, setPlan,
    };
  }, [config, cityId, loc, marks, tab, plan, askLoc, toast]);

  if (path.startsWith('/s/')) return <SharePage id={path.slice(3)} />;
  if (path === '/privacy') return <Privacy onBack={() => { if (depth.current > 0) history.back(); else { history.replaceState(null, '', '/'); setPath('/'); } }} />;
  if (err) return <div className="gate"><h1>Giro</h1><p>{err}</p><button className="btn primary" onClick={load}>Riprova</button></div>;
  if (!ctx) return <div className="gate"><Spinner /></div>;
  if (needPass) return <PassGate onOk={() => { setNeedPass(false); load(); }} />;

  const itemId = path.startsWith('/i/') ? path.slice(3) : null;
  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <main className="main">
          {tab === '/' && <Feed />}
          {tab === '/mappa' && <MapPage />}
          {tab === '/assistente' && <Chat />}
          {tab === '/salvati' && <Saved />}
          {tab === '/impostazioni' && <Settings />}
        </main>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.path} className={tab === t.path ? 'on' : ''} onClick={() => ctx.go(t.path)} aria-label={t.label}>
              <Icon n={t.icon} fill={tab === t.path && t.icon === 'heart'} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
        {itemId && <Detail key={itemId} id={itemId} />}
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
      </div>
    </Ctx.Provider>
  );
}

function PassGate({ onOk }: { onOk: () => void }) {
  const [v, setV] = useState('');
  return (
    <form className="gate" onSubmit={(e) => { e.preventDefault(); local.set('giro.pass', v.trim()); onOk(); }}>
      <h1>Giro</h1>
      <p>Inserisci il codice d'ingresso che ti ha dato chi ti ha invitato.</p>
      <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder="Codice" autoFocus />
      <button className="btn primary" disabled={!v.trim()}>Entra</button>
      <a className="link" href="/privacy">Privacy</a>
    </form>
  );
}
