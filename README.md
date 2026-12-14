# Giro

**Giro tells you what to do and where to go in a city, with no effort.** A feed that fills itself, tidy cards, a map of
the places you saved, and an assistant you can talk to.

Supported cities: London, Milan, Florence, Siena, Arezzo, Chianti, Valdarno.

🇮🇹 [Leggi in italiano](README.it.md) · Requirements and design (Italian): [docs/REQUISITI_E_DESIGN.md](docs/REQUISITI_E_DESIGN.md)

## Features

- **Self-filling feed**: new events, exhibitions, places and reads are found every day, without you searching.
- **Three kinds of cards**: dated **events and exhibitions**, timeless **places** (museums, galleries, bars, markets,
  bookshops) and **reads** (interviews and long-form articles: summary + link, never the full text).
- **Real social proof**: cards found on TikTok and Instagram keep the original video or post attached.
- **Enrichment**: each card gets a map location, encyclopedic background ("Culture") and a photo.
- **Learns your taste**: save / skip / "more like this" shape what you see next.
- **Assistant**: ask questions or let it plan your day.
- **Installable**: a PWA that works offline and can be added to the iPhone home screen.
- **Shareable pages** for single cards.

## Tech stack

| Part | Technology |
|------|------------|
| Frontend | React 19, Vite, Leaflet (map), service worker (PWA) |
| Backend | Cloudflare Workers with [Hono](https://hono.dev), Cloudflare D1 (SQLite) |
| Search | Tavily and Serper |
| LLM | Gemini by default; any provider can be plugged in through `worker/llm.ts` |
| Tests | Vitest, TypeScript |

## Getting started

Requirements: Node.js and a free Cloudflare account (only for deploying).

```bash
npm install
npm run keys    # copies the API keys from local .txt files into .dev.vars (never committed)
npm start       # builds the UI and starts the worker on http://localhost:8787
```

You need three API keys: `GEMINI_API_KEY`, `TAVILY_API_KEY`, `SERPER_API_KEY`. `npm run keys` reads them from
`geminiapi.txt`, `tavily.txt` and `serper.txt`; you can also write them directly in `.dev.vars`.

To fill the feed, open **Settings → Feed update → Now**, or press "Search now" on the empty feed.

Other commands:

| Command | What it does |
|---------|--------------|
| `npm test` | Run the automated tests |
| `npm run check` | Type-check the frontend and the worker |
| `npm run dev` + `npm run worker` | UI with hot reload (run the two in separate terminals) |
| `npm run deploy` | Build and publish to Cloudflare |
| `npm run secrets` | Upload the API keys to Cloudflare (never printed) |

First deploy on a new account: `npx wrangler login`, `npx wrangler d1 create giro`, copy the `database_id` into
`wrangler.jsonc`, then `npm run deploy` and `npm run secrets`.

## Project structure

| Folder | Contents |
|--------|----------|
| `worker/` | The server (Cloudflare Worker): API, feed engine, taste model, assistant |
| `worker/pipeline.ts` | *Discover* (search → cards) and *Enrich* (TikTok/Instagram, map, culture) |
| `worker/llm.ts` | The only place that talks to the language model: add new providers here |
| `worker/cities.ts` | Cities, update frequency, search queries and sources |
| `src/` | The UI (React): feed, card, map, assistant, saved, settings |
| `public/` | Icons, manifest and service worker |
| `test/` | Automated tests of the core logic |

## Configuration

In `wrangler.jsonc`, section `vars`:

| Variable | Meaning |
|----------|---------|
| `LLM_PROVIDER`, `LLM_MODEL` | Which model powers the assistant and the card summaries |
| `TAVILY_MONTHLY_CAP`, `TAVILY_DAILY_CAP` | Search budget (Tavily free tier: 1,000 searches/month) |
| `SERPER_DAILY_CAP` | Daily Serper searches |
| `CHAT_DAILY_CAP` | Daily assistant messages |

The live instance asks for an **access code** on first visit, so strangers cannot use up the free search quota.

## Where the cards come from

Each city has a set of **channels** (in `worker/cities.ts`), half "people" and half "culture":

| Channel | What it looks for | Where |
|---------|-------------------|-------|
| `tiktok`, `instagram` | Places, bars, markets, exhibitions people talk about | Only posts from the last month; the card is born from the post |
| `riviste` (magazines) | Exhibitions, reviews, interviews, architecture | Only listed sites (Time Out, Apollo, Frieze, Wallpaper, Artribune, Domus, local papers…) |
| `musei` (museums) | Current exhibitions, talks, tours | Only official sites of listed museums and venues |
| `web` | Local guides, independent galleries, bookshops, archives | Open search |

Each update runs 2 channels per "world" (4 on the first run or while a city has fewer than 60 cards). A timer every
10 minutes enriches 3 cards at a time with map, encyclopedia and photo. To add or remove a source, edit the lists in
`worker/cities.ts`.

## Status

About 240 cards online across the seven cities, around 15 automated tests.

Known limitations: many social cards have no photo (TikTok and Instagram don't provide one); Wikipedia rate limits mean
the "Culture" section can arrive a few hours later.

Roadmap:
- Claude adapter in `worker/llm.ts`
- Europeana and Ticketmaster sources
- Native iOS app: the UI talks to the server only through `src/api.ts`, so it can be wrapped with Capacitor by setting
  `VITE_API_BASE`, with no rewrite

## License

[MIT](LICENSE) © 2026 filippo0000
