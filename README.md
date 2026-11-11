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

## Da dove arrivano le schede

Ogni città ha dei **canali** (in `worker/cities.ts`), metà "gente" e metà "cultura":

| Canale | Cosa cerca | Dove |
|--------|-----------|------|
| `tiktok`, `instagram` | posti, locali, mercati, mostre di cui la gente parla | solo video/post dell'ultimo mese: la scheda nasce dal post e il post resta attaccato |
| `riviste` | mostre, recensioni, interviste, architettura | solo i siti elencati (Time Out, Apollo, Frieze, Wallpaper, Artribune, Domus, Zero, giornali locali…) |
| `musei` | mostre in corso, incontri, visite | solo i siti ufficiali di musei e luoghi d'arte elencati |
| `web` | guide locali, gallerie indipendenti, librerie, archivi | ricerca libera |

Tipi di scheda: eventi e mostre con data, **luoghi** che valgono sempre (musei, gallerie, locali, mercati, librerie) e
**letture** (interviste e approfondimenti: riassunto + link, mai il testo intero).
A ogni aggiornamento partono 2 canali per mondo (4 la prima volta o finché la città ha meno di 60 schede).
Per aggiungere o togliere una fonte basta modificare gli elenchi `riviste` e `musei` o le domande in `cities.ts`.

Conti delle ricerche Tavily (1.000 al mese): tetto 32 al giorno — circa 13 per scoprire, 6 per cercare altri video sulle
schede migliori, fino a 12 quando apri una scheda che non li ha ancora, il resto per l'assistente.

## Stato (11 novembre 2026)

Online ci sono circa 240 schede: Londra 58 (25 nate da TikTok/Instagram), Milano 44, Chianti 37, Firenze 29, Arezzo 27,
Siena 22, Valdarno 20. Il timer (ogni 10 minuti) completa 3 schede per volta con mappa, enciclopedia e foto, e ogni
giorno aggiunge schede nuove. Provati: codice d'ingresso, bacheca, assistente, pagine condivise; in locale anche
salva / no / altre così, gusti, piano della giornata, mappa, salvati, 15 test automatici.

Limiti noti: molte schede nate dai social non hanno foto (TikTok e Instagram non la danno); Wikipedia accetta poche
richieste al minuto, quindi la parte "Cultura" di una scheda può arrivare qualche ora dopo; il link contiene ancora
"germanacostruzioni" (si cambia dal pannello Cloudflare: Workers & Pages → Subdomain → Change).

Non ancora fatto: adattatore Claude; Europeana e Ticketmaster (servono chiavi); verifica su un iPhone vero dei player
TikTok/Instagram dentro la scheda (nel browser di prova non si caricavano) e dell'installazione sulla Home.

## Verso l'App Store

L'interfaccia è una normale web app che parla col server solo tramite `src/api.ts`. Per farne un'app nativa basta
avvolgerla con Capacitor e indicare l'indirizzo del server in `VITE_API_BASE`: non c'è niente da riscrivere.
