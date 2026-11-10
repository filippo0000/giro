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

## L'app online

Indirizzo: **https://giro.germanacostruzioni.workers.dev** (Cloudflare, piano gratuito).
Al primo accesso chiede il **codice d'ingresso**: è nel file `CODICE_INGRESSO.txt` in questa cartella (file locale, non va
su GitHub). Dallo agli amici: serve a evitare che estranei consumino le ricerche gratuite.

Sull'iPhone: apri l'indirizzo in Safari → Condividi → **Aggiungi alla schermata Home**.

Dopo una modifica al codice, per ripubblicare:
```bash
npm run deploy
```
Per ricaricare le chiavi sul server (solo se le cambi; non le mostra mai):
```bash
npm run secrets
```
Su questo PC Node non riconosce i certificati di rete: se `wrangler` dà errori di certificato, prima lancia
`$env:NODE_OPTIONS='--use-system-ca'` nello stesso terminale.

Prima pubblicazione da zero (già fatta, serve solo su un altro account): `npx wrangler login`, `npx wrangler d1 create giro`,
copia il `database_id` in `wrangler.jsonc`, poi `npm run deploy` e `npm run secrets`.

## Stato (10 novembre 2026)

Pubblicata e provata online: codice d'ingresso, bacheca di Londra riempita con dati veri, assistente, pagine condivise.
Il timer riempie da solo le altre città (una ogni 20 minuti) e completa le schede (3 ogni 20 minuti).
In locale provati anche: salva / no / altre così, gusti, piano della giornata, mappa, salvati, 15 test automatici.

Non ancora fatto: adattatore Claude; Europeana e Ticketmaster (servono chiavi); verifica su un iPhone vero dei player
TikTok/Instagram dentro la scheda (nel browser di prova non si caricavano) e dell'installazione sulla Home.

## Verso l'App Store

L'interfaccia è una normale web app che parla col server solo tramite `src/api.ts`. Per farne un'app nativa basta
avvolgerla con Capacitor e indicare l'indirizzo del server in `VITE_API_BASE`: non c'è niente da riscrivere.
