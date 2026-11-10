export interface Query { q: string; range: 'week' | 'month' }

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
  queries: (m: { month: string; year: number }) => Query[];
}

const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export function monthCtx(city: City, d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: city.tz, year: 'numeric', month: 'numeric' }).formatToParts(d);
  const mi = Number(parts.find((p) => p.type === 'month')!.value) - 1;
  const year = Number(parts.find((p) => p.type === 'year')!.value);
  return { month: (city.lang === 'en' ? EN : IT)[mi], year };
}

// Le domande sono in coppia: una sul "mondo gente", una sul "mondo cultura". A ogni giro ne partono due.
const itCity = (c: string) => ({ month, year }: { month: string; year: number }): Query[] => [
  { q: `cosa fare a ${c} questa settimana ${month} ${year} eventi`, range: 'week' },
  { q: `mostre a ${c} ${month} ${year} musei gallerie in corso`, range: 'month' },
  { q: `nuove aperture locali pop-up ${c} ${month} ${year}`, range: 'month' },
  { q: `${c} incontri libri presentazioni biblioteche archivi teatro ${month} ${year}`, range: 'month' },
  { q: `eventi ${c} weekend mercatini`, range: 'week' },
  { q: `${c} luoghi insoliti poco conosciuti da visitare storia`, range: 'month' },
];

const itCountry = (c: string, extra: string) => ({ month, year }: { month: string; year: number }): Query[] => [
  { q: `eventi ${c} questo fine settimana ${month} ${year}`, range: 'week' },
  { q: `mostre musei borghi da visitare ${c} ${month} ${year}`, range: 'month' },
  { q: `sagre feste mercatini ${c} ${month} ${year}`, range: 'month' },
  { q: `${extra} ${month} ${year}`, range: 'month' },
];

export const CITIES: City[] = [
  {
    id: 'londra', name: 'Londra', word: 'London', lang: 'en', tz: 'Europe/London', lat: 51.5074, lng: -0.1278,
    box: [-0.51, 51.28, 0.33, 51.69], every: 22, car: false,
    queries: ({ month, year }) => [
      { q: `best things to do in London this week ${month} ${year}`, range: 'week' },
      { q: `new exhibitions London ${month} ${year} museums galleries`, range: 'month' },
      { q: `new openings and pop-ups London ${month} ${year}`, range: 'month' },
      { q: `London talks book events libraries archives theatre ${month} ${year}`, range: 'month' },
      { q: `London this weekend events markets`, range: 'week' },
      { q: `unusual hidden places London history locals recommend`, range: 'month' },
    ],
  },
  { id: 'milano', name: 'Milano', word: 'Milano', lang: 'it', tz: 'Europe/Rome', lat: 45.4642, lng: 9.19, box: [9.04, 45.39, 9.28, 45.54], every: 22, car: false, queries: itCity('Milano') },
  { id: 'firenze', name: 'Firenze', word: 'Firenze', lang: 'it', tz: 'Europe/Rome', lat: 43.7696, lng: 11.2558, box: [11.15, 43.72, 11.34, 43.83], every: 60, car: false, queries: itCity('Firenze') },
  { id: 'siena', name: 'Siena', word: 'Siena', lang: 'it', tz: 'Europe/Rome', lat: 43.3188, lng: 11.3308, box: [11.27, 43.28, 11.39, 43.36], every: 60, car: false, queries: itCity('Siena') },
  { id: 'arezzo', name: 'Arezzo', word: 'Arezzo', lang: 'it', tz: 'Europe/Rome', lat: 43.4633, lng: 11.8796, box: [11.78, 43.4, 11.97, 43.53], every: 60, car: true, queries: itCountry('Arezzo', 'ArezzoNotizie Arezzo24 cosa fare Arezzo e provincia') },
  { id: 'chianti', name: 'Chianti', word: 'Chianti', lang: 'it', tz: 'Europe/Rome', lat: 43.5853, lng: 11.3163, box: [11.1, 43.35, 11.55, 43.72], every: 66, car: true, queries: itCountry('Chianti', 'cantine aperte degustazioni vino Chianti Classico Greve Radda Castellina') },
  { id: 'valdarno', name: 'Valdarno', word: 'Valdarno', lang: 'it', tz: 'Europe/Rome', lat: 43.5235, lng: 11.57, box: [11.38, 43.42, 11.75, 43.72], every: 66, car: true, queries: itCountry('Valdarno', 'Rete Valdarno eventi Montevarchi San Giovanni Valdarno Figline Terranuova') },
];

export const cityOf = (id: string): City => CITIES.find((c) => c.id === id) || CITIES[0];
