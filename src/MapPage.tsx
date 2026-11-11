import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api, type Item } from './api';
import { useApp, Icon, Photo } from './ui';
import { kindOf, mapsLink, km, kmText } from './lib';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function MapPage() {
  const app = useApp();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [saved, setSaved] = useState<Item[]>([]);
  const [board, setBoard] = useState<Item[]>([]);
  const [all, setAll] = useState(false);
  const [sel, setSel] = useState<Item | null>(null);

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, attributionControl: true, fadeAnimation: false }).setView([app.city.lat, app.city.lng], app.city.car ? 11 : 12);
    // Mappa di OpenStreetMap: gratis e senza chiave (va bene per un uso personale, con la citazione in basso).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', () => setSel(null));
    map.current = m;
    setTimeout(() => m.invalidateSize(), 50);
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => { api.saved().then((r) => setSaved(r.items)).catch(() => {}); }, []);
  useEffect(() => {
    if (all) api.feed(app.city.id, 'tutto', 'tutti').then((r) => setBoard(r.items)).catch(() => {});
  }, [all, app.city.id]);

  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    const state = (it: Item) => (app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark);
    const mine = saved.filter((it) => state(it) === 'saved' || state(it) === 'more');
    const list = [...mine, ...(all ? board.filter((b) => !mine.some((s) => s.id === b.id) && state(b) !== 'dismissed') : [])];
    for (const it of list) {
      if (it.lat == null || it.lng == null) continue;
      const on = mine.includes(it);
      const icon = L.divIcon({ className: '', html: `<div class="mpin ${it.world} ${on ? 'on' : ''}">${kindOf(it.kind).icon}</div>`, iconSize: [36, 36], iconAnchor: [18, 18] });
      L.marker([it.lat, it.lng], { icon, title: it.title }).on('click', (e) => { L.DomEvent.stopPropagation(e); setSel(it); }).addTo(g);
      if (it.city === app.city.id) pts.push([it.lat, it.lng]);
    }
    if (app.loc) L.circleMarker([app.loc.lat, app.loc.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f7df6', fillOpacity: 1 }).addTo(g);
    const stops = (app.plan?.stops || []).filter((s) => s.lat != null && s.lng != null);
    if (stops.length) {
      const line = stops.map((s) => [s.lat!, s.lng!] as L.LatLngExpression);
      L.polyline(line, { color: '#e2553d', weight: 4, opacity: 0.85, dashArray: '2 9', lineCap: 'round' }).addTo(g);
      stops.forEach((s, i) => L.marker([s.lat!, s.lng!], { zIndexOffset: 1000, icon: L.divIcon({ className: '', html: `<div class="mnum">${i + 1}</div><div class="mlabel">${esc(s.start)} ${esc(s.title)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(g));
      m.fitBounds(L.latLngBounds(line).pad(0.25), { maxZoom: 15 });
    } else if (pts.length) m.fitBounds(L.latLngBounds(pts).pad(0.2), { maxZoom: 15 });
    else m.setView([app.city.lat, app.city.lng], app.city.car ? 11 : 12);
  }, [saved, board, all, app.city.id, app.plan, app.marks, app.loc]);

  const mark = (it: Item) => (app.marks[it.id] !== undefined ? app.marks[it.id] : it.mark);
  const nopos = saved.filter((it) => it.city === app.city.id && (mark(it) === 'saved' || mark(it) === 'more') && it.lat == null).length;
  return (
    <div className="page map-page">
      <div ref={el} className="map" />
      <div className="map-top">
        <div className="chips scroll-x">
          {app.config.cities.map((c) => <button key={c.id} className={`chip solid ${c.id === app.city.id ? 'on' : ''}`} onClick={() => { app.setCity(c.id); setSel(null); }}>{c.name}</button>)}
        </div>
        <div className="map-tools">
          <button className={`chip solid ${all ? 'on' : ''}`} onClick={() => setAll(!all)}>{all ? '✓ ' : ''}Anche la bacheca</button>
          <button className="chip solid" onClick={() => { app.askLoc(); if (app.loc) map.current?.setView([app.loc.lat, app.loc.lng], 15); }}><Icon n="locate" size={15} /> Dove sono</button>
          {app.plan && <button className="chip solid on" onClick={() => app.setPlan(null)}>✕ {app.plan.title}</button>}
        </div>
      </div>
      {!sel && saved.length === 0 && !all && !app.plan && <div className="map-hint">Qui vedi i posti che salvi. Per ora non hai salvato niente: tocca ♥ su una scheda.</div>}
      {sel && (
        <div className="map-card">
          <button className="map-card-main" onClick={() => app.go(`/i/${sel.id}`)}>
            <Photo it={sel} className="thumb" />
            <span>
              <small>{kindOf(sel.kind).label}{sel.area ? ` · ${sel.area}` : ''}{app.loc && sel.lat != null && km(app.loc, { lat: sel.lat, lng: sel.lng! }) < 80 ? ` · ${kmText(km(app.loc, { lat: sel.lat, lng: sel.lng! }))} da te` : ''}</small>
              <b>{sel.title}</b><em>{sel.what}</em>
            </span>
          </button>
          <div className="map-card-row">
            <a className="btn primary" href={mapsLink(sel)} target="_blank" rel="noreferrer"><Icon n="nav" size={17} /> Portami lì</a>
            <button className="btn" onClick={() => app.go(`/i/${sel.id}`)}>Apri scheda</button>
          </div>
        </div>
      )}
      {!sel && nopos > 0 && !app.plan && <div className="map-hint">{nopos === 1 ? '1 posto salvato non è ancora sulla mappa' : `${nopos} posti salvati non sono ancora sulla mappa`}: sto cercando la posizione, riprova tra qualche minuto. Intanto li trovi in «Salvati» con il pulsante per Google Maps.</div>}
    </div>
  );
}
