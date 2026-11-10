# Giro

App che dice cosa fare e dove andare in una città, senza sforzo: bacheca che si riempie da sola, schede ordinate,
mappa dei salvati, assistente con cui parlare. Città: Londra, Milano, Firenze, Siena, Arezzo, Chianti, Valdarno.

Requisiti e design: [docs/REQUISITI_E_DESIGN.md](docs/REQUISITI_E_DESIGN.md).

## Avviarla sul PC

```bash
npm install
```
```bash
npm run keys
```
```bash
npm start
```

Poi apri http://localhost:8787. `npm run keys` copia le tre chiavi dai file `.txt` del PC dentro `.dev.vars`
(file locale, mai su GitHub) senza mostrarle. La bacheca si riempie da **Impostazioni → Aggiornamento della bacheca → Ora**
oppure col pulsante "Cerca adesso" nella bacheca vuota.

Altri comandi: `npm test` (test automatici), `npm run check` (controllo del codice), `npm run dev` (interfaccia con
ricarica istantanea, insieme a `npm run worker` in un altro terminale).

## Com'è fatta

| Cartella | Cosa contiene |
|----------|---------------|
| `worker/` | Il server (Cloudflare Worker): API, motore della bacheca, gusti, assistente |
| `worker/pipeline.ts` | Scopri (ricerca → schede) e Arricchisci (TikTok/Instagram, mappa, cultura) |
| `worker/llm.ts` | Unico punto in cui si parla col modello: qui si aggiunge Claude |
| `worker/cities.ts` | Città, frequenza di aggiornamento, domande di ricerca |
| `src/` | L'interfaccia (React): bacheca, scheda, mappa, assistente, salvati, impostazioni |
| `public/` | Icone, manifest e service worker (app installabile, apribile offline) |
| `test/` | Test automatici della logica |

Impostazioni (in `wrangler.jsonc`, sezione `vars`): `LLM_PROVIDER`, `LLM_MODEL`, tetti delle ricerche
(`TAVILY_MONTHLY_CAP`, `TAVILY_DAILY_CAP`, `SERPER_DAILY_CAP`, `CHAT_DAILY_CAP`).

## Pubblicarla (per usarla dall'iPhone)

Serve l'accesso a Cloudflare (gratis). Una volta sola:

```bash
npx wrangler login
```
```bash
npx wrangler d1 create giro
```
Copia il `database_id` che compare dentro `wrangler.jsonc`, poi carica le chiavi come segreti (te le chiede una alla volta):
```bash
npx wrangler secret put GEMINI_API_KEY
```
```bash
npx wrangler secret put TAVILY_API_KEY
```
```bash
npx wrangler secret put SERPER_API_KEY
```
```bash
npx wrangler secret put APP_PASSCODE
```
`APP_PASSCODE` è un codice d'ingresso a tua scelta: lo dai agli amici, così nessun estraneo consuma le ricerche gratuite.
Infine:
```bash
npm run deploy
```
Sull'iPhone: apri l'indirizzo in Safari → Condividi → **Aggiungi alla schermata Home**.

## Stato (10 novembre 2026)

Fatto e provato in locale con le chiavi vere: bacheca di Londra (19 schede) e Milano (12), video TikTok e post Instagram
dell'ultimo mese, posizione sulla mappa, enciclopedia/guida/libri, meteo, salva / no / altre così, gusti che si imparano,
assistente con piano della giornata e memoria, mappa, salvati, link condivisi, 15 test automatici.

Non ancora fatto: pubblicazione su Cloudflare e GitHub; adattatore Claude; Europeana e Ticketmaster (servono chiavi);
i player TikTok/Instagram dentro la scheda vanno verificati su un iPhone vero (nel browser di prova non si caricavano).

## Verso l'App Store

L'interfaccia è una normale web app che parla col server solo tramite `src/api.ts`. Per farne un'app nativa basta
avvolgerla con Capacitor e indicare l'indirizzo del server in `VITE_API_BASE`: non c'è niente da riscrivere.
