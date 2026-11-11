import { createContext, useContext, useState } from 'react';
import type { City, Config, Item, Plan } from './api';
import { kindOf, tint } from './lib';

const PATHS: Record<string, string> = {
  board: 'M4 5h7v6H4zM13 5h7v9h-7zM4 13h7v6H4zM13 16h7v3h-7z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  chat: 'M4 5h16v11H9l-5 4V5z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  x: 'M6 6l12 12M18 6 6 18',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  back: 'M15 5l-7 7 7 7',
  send: 'M4 12l16-8-6 16-3-7-7-1z',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  tag: 'M3 12V4h8l10 10-8 8L3 12zM7.5 7.5h.01',
  play: 'M8 5v14l11-7L8 5z',
  nav: 'M12 2l7 19-7-4-7 4 7-19z',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  refresh: 'M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  locate: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4',
};

export function Icon({ n, size = 22, fill = false }: { n: string; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n] || ''} />
    </svg>
  );
}

export interface AppCtx {
  config: Config;
  city: City;
  setCity: (id: string) => void;
  loc: { lat: number; lng: number } | null;
  askLoc: () => void;
  toast: (msg: string) => void;
  go: (path: string) => void;
  back: () => void;
  marks: Record<string, string | null>;
  setMark: (it: Item, state: string) => void;
  share: (b: { ids?: string[]; city?: string }, title: string) => void;
  plan: Plan | null;
  setPlan: (p: Plan | null) => void;
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

/** Foto della scheda; se manca o non si carica, un fondo colorato con il simbolo del tipo. */
export function Photo({ it, className = '', slimIfEmpty = false }: { it: { title: string; kind: string; image: string | null }; className?: string; slimIfEmpty?: boolean }) {
  const [bad, setBad] = useState(false);
  const has = !!it.image && !bad;
  return (
    <div className={`photo ${className} ${!has && slimIfEmpty ? 'slim' : ''}`} style={{ background: tint(it.title) }}>
      <span className="photo-emoji">{kindOf(it.kind).icon}</span>
      {has && <img src={it.image!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="spinner"><i />{label && <span>{label}</span>}</div>;
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return <div className="empty"><div className="empty-icon">{icon}</div><h3>{title}</h3><div>{children}</div></div>;
}
