export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  GEMINI_API_KEY?: string;
  TAVILY_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  APP_PASSCODE?: string;
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  LLM_FALLBACK_MODEL?: string;
  TAVILY_MONTHLY_CAP?: string;
  TAVILY_DAILY_CAP?: string;
  CHAT_DAILY_CAP?: string;
}

export interface Item {
  id: string;
  city: string;
  kind: string;
  world: 'gente' | 'cultura';
  title: string;
  norm: string;
  what: string | null;
  why: string | null;
  tags: string[];
  start_date: string | null;
  end_date: string | null;
  hours: string | null;
  price: string | null;
  free: number;
  venue: string | null;
  address: string | null;
  area: string | null;
  topic: string | null;
  url: string | null;
  lat: number | null;
  lng: number | null;
  image: string | null;
  image_credit?: string | null; // JSON { t, u }: da dove viene la foto
  source_url: string | null;
  source_name: string | null;
  quality: number;
  enrich: string;
  origin: string;
  owner: string | null;
  created_at: number;
  updated_at: number;
}

export interface Link {
  item_id: string;
  kind: string; // tiktok | instagram | wikipedia | guida | libro | articolo
  url: string;
  title: string | null;
  author: string | null;
  snippet: string | null;
  image: string | null;
  ext_id: string | null;
  posted_at: number | null;
}

export interface Profile {
  name?: string;
  home?: string;
  w: Record<string, number>;
  facts: string[];
  base: Record<string, { label: string; lat: number; lng: number }>;
}

export const KINDS = ['evento', 'mostra', 'popup', 'mercato', 'locale', 'posto', 'museo', 'spettacolo', 'sagra', 'cantina', 'libreria', 'esperienza', 'galleria', 'lettura'] as const;

export const TAGS = [
  'arte', 'design', 'moda', 'fotografia', 'storia', 'architettura', 'musica', 'teatro', 'cinema', 'libri',
  'cibo', 'vino', 'cocktail', 'caffe', 'mercati', 'shopping', 'vintage', 'natura', 'panorama', 'sport',
  'nightlife', 'famiglia', 'gratis', 'natale', 'festival', 'artigianato', 'scienza', 'tradizione', 'lusso',
  'economico', 'aperto', 'chiuso', 'romantico', 'insolito',
] as const;
