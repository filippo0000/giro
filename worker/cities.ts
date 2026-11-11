// Città e CANALI di scoperta. Ogni canale è una ricerca fatta in un posto preciso:
//  tiktok / instagram -> cosa dice la gente (i post stessi sono la fonte)
//  riviste            -> riviste, giornali, interviste (solo i siti elencati)
//  musei              -> siti ufficiali di musei e luoghi d'arte (solo i siti elencati)
//  web                -> ricerca libera (guide locali, elenchi)
export type Via = 'tiktok' | 'instagram' | 'riviste' | 'musei' | 'web';
export interface Channel { q: string; range: 'week' | 'month'; via: Via }

export interface City {
  id: string;
  name: string;      // nome mostrato
  word: string;      // parola usata nelle ricerche
  lang: 'en' | 'it';
  tz: string;
  lat: number;
  lng: number;
  box: [number, number, number, number]; // ovest, sud, est, nord
  every: number;     // ore tra un aggiornamento e l'altro
  car: boolean;      // ci si muove in auto
  step: number;      // quanti canali per mondo a ogni aggiornamento
  riviste: string[];
  musei: string[];
  gente: (m: Month) => Channel[];
  cultura: (m: Month) => Channel[];
}
interface Month { month: string; year: number }

const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export function monthCtx(city: City, d = new Date()): Month {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: city.tz, year: 'numeric', month: 'numeric' }).formatToParts(d);
  const mi = Number(parts.find((p) => p.type === 'month')!.value) - 1;
  return { month: (city.lang === 'en' ? EN : IT)[mi], year: Number(parts.find((p) => p.type === 'year')!.value) };
}

const itGente = (c: string) => ({ month, year }: Month): Channel[] => [
  { via: 'tiktok', range: 'month', q: `${c} posti da provare` },
  { via: 'instagram', range: 'month', q: `${c} nuova apertura ristorante locale` },
  { via: 'web', range: 'week', q: `cosa fare a ${c} questa settimana ${month} ${year}` },
  { via: 'tiktok', range: 'month', q: `${c} dove mangiare` },
  { via: 'tiktok', range: 'week', q: `${c} cosa fare weekend` },
  { via: 'instagram', range: 'month', q: `${c} bar caffè pasticceria` },
  { via: 'tiktok', range: 'month', q: `${c} posti nascosti segreti` },
  { via: 'web', range: 'month', q: `nuove aperture locali pop-up ${c} ${month} ${year}` },
  { via: 'instagram', range: 'month', q: `${c} mercatino vintage negozi` },
  { via: 'tiktok', range: 'month', q: `${c} aperitivo locali` },
];
const itCultura = (c: string) => ({ month, year }: Month): Channel[] => [
  { via: 'riviste', range: 'month', q: `mostre ${c} da vedere ${month} ${year}` },
  { via: 'musei', range: 'month', q: `${c} mostra in corso` },
  { via: 'riviste', range: 'month', q: `intervista artista curatore mostra ${c}` },
  { via: 'web', range: 'month', q: `gallerie d'arte indipendenti spazi espositivi fondazioni ${c} da visitare` },
  { via: 'tiktok', range: 'month', q: `${c} mostra da vedere` },
  { via: 'riviste', range: 'month', q: `${c} architettura design nuovo spazio inaugurazione` },
  { via: 'web', range: 'month', q: `librerie storiche biblioteche archivi case museo ${c} da visitare` },
  { via: 'instagram', range: 'month', q: `${c} mostra inaugurazione galleria` },
  { via: 'musei', range: 'month', q: `${c} incontro visita guidata conferenza ${month} ${year}` },
  { via: 'web', range: 'month', q: `teatro concerti ${c} ${month} ${year} da non perdere` },
];
const countryGente = (c: string, towns: string) => ({ month, year }: Month): Channel[] => [
  { via: 'web', range: 'week', q: `eventi ${c} questo fine settimana ${month} ${year}` },
  { via: 'tiktok', range: 'month', q: `${c} cosa vedere posti` },
  { via: 'web', range: 'month', q: `sagre feste mercatini ${c} ${month} ${year}` },
  { via: 'instagram', range: 'month', q: `${c} ristorante trattoria cantina` },
  { via: 'riviste', range: 'week', q: `${towns} eventi weekend` },
  { via: 'tiktok', range: 'month', q: `${c} dove mangiare degustazione` },
];
const countryCultura = (c: string, towns: string) => ({ month, year }: Month): Channel[] => [
  { via: 'riviste', range: 'month', q: `${c} mostra museo inaugurazione ${month} ${year}` },
  { via: 'web', range: 'month', q: `borghi pievi castelli musei ${c} da visitare` },
  { via: 'riviste', range: 'month', q: `${towns} teatro concerto incontro libro` },
  { via: 'instagram', range: 'month', q: `${c} borgo castello pieve` },
  { via: 'web', range: 'month', q: `${c} storia luoghi d'arte poco conosciuti` },
];

const IT_ART = ['artribune.com', 'exibart.com', 'finestresullarte.info', 'ilgiornaledellarte.com'];
const TOSCANA = ['intoscana.it', 'lanazione.it', 'visittuscany.com'];

export const CITIES: City[] = [
  {
    id: 'londra', name: 'Londra', word: 'London', lang: 'en', tz: 'Europe/London', lat: 51.5074, lng: -0.1278,
    box: [-0.51, 51.28, 0.33, 51.69], every: 22, car: false, step: 2,
    riviste: ['timeout.com', 'theguardian.com', 'londonist.com', 'ianvisits.co.uk', 'apollo-magazine.com', 'frieze.com', 'wallpaper.com', 'dezeen.com', 'artreview.com',
      'theartnewspaper.com', 'standard.co.uk', 'itsnicethat.com', 'creativereview.co.uk', 'monocle.com', 'secretldn.com'],
    musei: ['vam.ac.uk', 'tate.org.uk', 'britishmuseum.org', 'nationalgallery.org.uk', 'npg.org.uk', 'barbican.org.uk', 'designmuseum.org', 'wellcomecollection.org',
      'royalacademy.org.uk', 'southbankcentre.co.uk', 'bl.uk', 'soane.org', 'serpentinegalleries.org', 'whitechapelgallery.org', 'thephotographersgallery.org.uk',
      'courtauld.ac.uk', 'wallacecollection.org', 'londonmuseum.org.uk', 'sciencemuseum.org.uk', 'nhm.ac.uk'],
    gente: ({ month, year }) => [
      { via: 'tiktok', range: 'month', q: 'London hidden gems places to visit' },
      { via: 'instagram', range: 'month', q: 'London new restaurant opening must try' },
      { via: 'web', range: 'week', q: `best things to do in London this week ${month} ${year}` },
      { via: 'tiktok', range: 'month', q: 'London food spots worth it' },
      { via: 'tiktok', range: 'week', q: 'London things to do this weekend' },
      { via: 'instagram', range: 'month', q: 'London coffee shop bakery' },
      { via: 'tiktok', range: 'month', q: 'London vintage markets shopping' },
      { via: 'web', range: 'month', q: `new openings and pop-ups London ${month} ${year}` },
      { via: 'instagram', range: 'month', q: 'London cosy pub bar' },
      { via: 'tiktok', range: 'month', q: `London free things to do ${month}` },
    ],
    cultura: ({ month, year }) => [
      { via: 'riviste', range: 'month', q: `London exhibitions to see review ${month} ${year}` },
      { via: 'musei', range: 'month', q: 'London exhibition now on new display' },
      { via: 'riviste', range: 'month', q: 'interview artist curator London exhibition' },
      { via: 'web', range: 'month', q: 'independent galleries art spaces foundations London to visit now' },
      { via: 'tiktok', range: 'month', q: 'London exhibition museum must see' },
      { via: 'riviste', range: 'month', q: 'London architecture design new space opening' },
      { via: 'web', range: 'month', q: 'London historic bookshops libraries archives house museums hidden' },
      { via: 'instagram', range: 'month', q: 'London gallery exhibition opening' },
      { via: 'musei', range: 'month', q: `London talk lecture late opening ${month} ${year}` },
      { via: 'web', range: 'month', q: `London theatre concerts ${month} ${year} not to miss` },
    ],
  },
  {
    id: 'milano', name: 'Milano', word: 'Milano', lang: 'it', tz: 'Europe/Rome', lat: 45.4642, lng: 9.19, box: [9.04, 45.39, 9.28, 45.54], every: 22, car: false, step: 2,
    riviste: [...IT_ART, 'domusweb.it', 'zero.eu', 'rivistastudio.com', 'elledecor.com', 'living.corriere.it', 'abitare.it', 'milanosegreta.co', 'yesmilano.it', 'milanotoday.it', 'flash---art.it'],
    musei: ['pinacotecabrera.org', 'triennale.org', 'fondazioneprada.org', 'museodelnovecento.org', 'pirellihangarbicocca.org', 'palazzorealemilano.it', 'mudec.it', 'adidesignmuseum.org',
      'museopoldipezzoli.it', 'ambrosiana.it', 'gallerieditalia.com', 'museoscienza.org', 'fondazionefeltrinelli.it', 'pacmilano.it', 'armanisilos.com', 'museobagattivalsecchi.org'],
    gente: itGente('Milano'), cultura: itCultura('Milano'),
  },
  {
    id: 'firenze', name: 'Firenze', word: 'Firenze', lang: 'it', tz: 'Europe/Rome', lat: 43.7696, lng: 11.2558, box: [11.15, 43.72, 11.34, 43.83], every: 60, car: false, step: 2,
    riviste: [...IT_ART, ...TOSCANA, 'firenzetoday.it', 'ilreporter.it', 'theflorentine.net', '055firenze.it'],
    musei: ['uffizi.it', 'palazzostrozzi.org', 'museonovecento.it', 'bargellomusei.it', 'museodeglinnocenti.it', 'museomarinomarini.it', 'galleriaaccademiafirenze.it', 'duomo.firenze.it', 'musefirenze.it', 'museogalileo.it'],
    gente: itGente('Firenze'), cultura: itCultura('Firenze'),
  },
  {
    id: 'siena', name: 'Siena', word: 'Siena', lang: 'it', tz: 'Europe/Rome', lat: 43.3188, lng: 11.3308, box: [11.27, 43.28, 11.39, 43.36], every: 60, car: false, step: 1,
    riviste: [...IT_ART, ...TOSCANA, 'sienanews.it', 'ilcittadinoonline.it', 'sienafree.it', 'radiosienatv.it'],
    musei: ['santamariadellascala.com', 'operaduomo.siena.it', 'museisenesi.org', 'pinacotecanazionale.siena.it', 'terresiena.it'],
    gente: itGente('Siena'), cultura: itCultura('Siena'),
  },
  {
    id: 'arezzo', name: 'Arezzo', word: 'Arezzo', lang: 'it', tz: 'Europe/Rome', lat: 43.4633, lng: 11.8796, box: [11.78, 43.4, 11.97, 43.53], every: 60, car: true, step: 1,
    riviste: [...TOSCANA, 'arezzonotizie.it', 'arezzo24.net', 'corrierediarezzo.it', 'saturnonotizie.it', 'finestresullarte.info', 'solosagre.it'],
    musei: ['fondazioneguidodarezzo.com', 'discoverarezzo.com', 'museiarezzo.it', 'fondazionebruschi.it'],
    gente: countryGente('Arezzo', 'Arezzo'), cultura: countryCultura('Arezzo', 'Arezzo'),
  },
  {
    id: 'chianti', name: 'Chianti', word: 'Chianti', lang: 'it', tz: 'Europe/Rome', lat: 43.5853, lng: 11.3163, box: [11.1, 43.35, 11.55, 43.72], every: 66, car: true, step: 1,
    riviste: [...TOSCANA, 'gazzettinodelchianti.it', 'chianticlassico.com', 'winenews.it', 'solosagre.it', 'firenzetoday.it', 'sienanews.it'],
    musei: ['chianticlassico.com', 'museisenesi.org', 'visitchianti.net'],
    gente: countryGente('Chianti', 'Greve Radda Castellina Gaiole Panzano'), cultura: countryCultura('Chianti', 'Greve Radda Castellina Gaiole'),
  },
  {
    id: 'valdarno', name: 'Valdarno', word: 'Valdarno', lang: 'it', tz: 'Europe/Rome', lat: 43.5235, lng: 11.57, box: [11.38, 43.42, 11.75, 43.72], every: 66, car: true, step: 1,
    riviste: [...TOSCANA, 'retevaldarno.it', 'valdarnopost.it', 'valdarno24.it', 'arezzonotizie.it', 'solosagre.it'],
    musei: ['museidelvaldarno.it', 'museomine.it', 'casamasaccio.it'],
    gente: countryGente('Valdarno', 'Montevarchi San Giovanni Valdarno Figline Terranuova'), cultura: countryCultura('Valdarno', 'Montevarchi San Giovanni Valdarno Figline'),
  },
];

export const cityOf = (id: string): City => CITIES.find((c) => c.id === id) || CITIES[0];
