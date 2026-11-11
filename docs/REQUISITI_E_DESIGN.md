# Giro — requisiti e design (versione breve, stile Software Engineering 2)

Nome provvisorio dell'app: **Giro**. Ultimo aggiornamento: 10 novembre 2026.

## 1. Scopo

Dire a una persona cosa fare e dove andare in una città **senza sforzo da parte sua**: una bacheca che si
riempie da sola, schede ordinate, una mappa dei posti salvati e un assistente con cui parlare.

Due mondi con la stessa importanza: **la gente** (video TikTok e post Instagram recenti) e **la cultura**
(riviste, guide, musei, enciclopedia, libri).

## 2. Requisiti

### Obiettivi (G)
| # | Obiettivo |
|---|-----------|
| G1 | Aprendo l'app trovo cose nuove da fare nella città scelta, senza cercare niente |
| G2 | Per ogni cosa capisco in pochi secondi cos'è, perché vale, quando, quanto costa, quanto dista, chi lo dice |
| G3 | Vedo sia cosa ne dice la gente sia il contesto culturale |
| G4 | Ritrovo sulla mappa tutto quello che ho salvato |
| G5 | Posso farmi organizzare una giornata parlando |
| G6 | L'app impara cosa mi piace |
| G7 | Posso mandare una scheda o una lista a un amico con un link |

### Requisiti funzionali (R)
- **R1** Il sistema aggiorna da solo la bacheca: Londra e Milano ogni giorno; Firenze, Siena, Arezzo, Chianti, Valdarno ogni 2-3 giorni.
- **R2** Ogni scheda ha: titolo, tipo, cos'è, perché vale, date, orari, prezzo, luogo, zona, fonte con link.
- **R3** Per ogni scheda il sistema cerca video TikTok e post Instagram dell'ultimo mese e li mostra col player ufficiale.
- **R4** Per ogni scheda il sistema cerca voce di enciclopedia, guida di viaggio e libri sull'argomento (solo riassunto + link).
- **R5** L'utente può salvare, scartare ("No") o chiedere "Altre così"; la bacheca si riordina sui suoi gusti.
- **R6** La mappa mostra i salvati (e, a richiesta, tutta la bacheca) e la posizione dell'utente.
- **R7** L'assistente conosce salvati, bacheca, gusti, meteo e posizione; propone piani con orari e spostamenti; ricorda ciò che l'utente gli dice; aggiunge posti indicati dall'utente; cerca sul web quando serve.
- **R8** L'utente può condividere una scheda o una lista con un link pubblico in sola lettura.
- **R9** Le cose scadute spariscono dalla bacheca.

### Requisiti non funzionali
- **N1 Costo zero**: solo piani gratuiti; il sistema conta le ricerche e si ferma prima del limite.
- **N2 Sicurezza delle chiavi**: le chiavi stanno solo sul server, mai nel telefono né su GitHub.
- **N3 iPhone**: web app installabile ("Aggiungi a Home"), utilizzabile con una mano, apribile anche senza rete (ultima bacheca vista).
- **N4 Portabilità**: diventare app nativa deve essere un passo in più (involucro Capacitor), non un rifacimento.
- **N5 Modello sostituibile**: cambiare modello (Gemini → Claude) è un'impostazione.
- **N6 Rispetto delle regole**: niente lettura diretta di feed TikTok/Instagram, niente copie di articoli o libri.

### Assunzioni di dominio (D)
- **D1** I siti locali (Time Out, Londonist, Zero, giornali locali…) pubblicano gli eventi notevoli; Tavily li trova.
- **D2** Tavily con filtro "ultimo mese" e dominio tiktok.com / instagram.com restituisce contenuti freschi su posti precisi.
- **D3** La data di un video TikTok si ricava dal suo id; quella di un post Instagram dal suo codice.
- **D4** Copertura attesa: 65-85% delle cose notevoli; i contenuti di nicchia restano fuori.

## 3. Design

### Architettura
```
 iPhone (PWA React)  ──HTTPS──►  Cloudflare Worker (Hono)  ──►  D1 (database SQL)
   bacheca · scheda · mappa         /api/*  + timer ogni 20'        schede, link, utenti,
   assistente · salvati             serve anche i file dell'app     salvataggi, chat, contatori
                                          │
                 ┌────────────┬───────────┼───────────────┬─────────────────┐
              Tavily       Serper       Gemini      OpenStreetMap      Wikipedia · Wikivoyage
            (ricerca)    (riserva)   (scrive/parla)  (posizioni)    Open Library · Open-Meteo
```
Un solo servizio da pubblicare. Il telefono non parla mai con i servizi esterni: passa sempre dal Worker.

### Il motore della bacheca (`worker/pipeline.ts`, canali in `worker/cities.ts`)
1. **Scopri** — ogni città ha canali di due mondi. *Gente*: ricerche dentro TikTok e Instagram (ultimo mese) più guide locali.
   *Cultura*: ricerche dentro un elenco di riviste e giornali, dentro i siti ufficiali di musei e luoghi d'arte, più ricerca libera.
   Il modello legge i post e le pagine e ne ricava schede di tre tipi: cose con data, luoghi che valgono sempre, letture
   (interviste, recensioni). La scheda nata da un post tiene attaccato quel post. Doppioni e cose finite vengono scartati;
   se un posto è già in bacheca gli si aggiunge solo il nuovo video.
2. **Completa** — gratis, per tutte: posizione (OpenStreetMap), enciclopedia, guida, libri sull'argomento, foto.
   Se Wikipedia risponde "troppe richieste", la parte culturale va in coda e si riprova più tardi.
3. **Social** — altri video/post sulla scheda (1 ricerca): da soli per le 6 schede migliori del giorno, e a richiesta quando
   l'utente apre una scheda che non li ha ancora (massimo 12 al giorno).
4. **Timer** — ogni 10 minuti un solo passo piccolo (una città *oppure* 3 schede): così si resta nei limiti gratuiti.

Bilancio Tavily (1.000/mese): tetto 32 al giorno e 950 al mese. Serper (non si rinnova) solo come riserva per TikTok
sulle schede importanti: massimo 4 al giorno.

### Gusti (`worker/recommender.ts`)
Raccomandazione basata sul contenuto, con feedback implicito. Ogni scheda ha etichette (argomenti, tipo, mondo).
Salva = +1, Altre così = +1,6, No = −1 sul peso di ogni etichetta. Punteggio della scheda =
qualità + gusto + urgenza (sta per finire / comincia ora) + se ne parla in questi giorni + novità.
Regola di varietà: mai tre schede dello stesso tipo di fila. Ogni scheda consigliata dice il perché ("Ti piace: arte").

### Assistente (`worker/assistant.ts`)
Una chiamata al modello con: chi è l'utente, meteo, salvati, bacheca, conversazione. Il modello risponde in formato
fisso: testo + azioni (salva, scarta, ricorda, dimentica, aggiungi posto, punto di partenza, cerca) + eventuale piano.
Il server esegue le azioni e calcola i tempi di spostamento tra le tappe (a piedi / mezzi / auto in Toscana).
Niente protocolli speciali del fornitore: per questo il modello è sostituibile (N5).

### Dati (D1)
`cities` (stato aggiornamento) · `items` (schede) · `links` (video, post, voci, libri) · `users` (profilo e gusti) ·
`marks` (salvato / scartato / altre così) · `chat` · `shares` (link condivisi) · `jobs` ("altre così" in coda) ·
`kv` (meteo in memoria) · `usage` (contatori delle ricerche).

### Identità e accesso
Nessun account: ogni telefono ha un codice casuale segreto. Facoltativo un **codice d'ingresso** unico (`APP_PASSCODE`)
per evitare che estranei consumino le ricerche gratuite. Le pagine condivise sono pubbliche e non consumano ricerche.

### Scelte e alternative scartate
| Scelta | Perché | Scartato |
|--------|--------|----------|
| Worker + D1 | gratis, un solo pezzo, timer incluso | Vercel + database esterno (più pezzi da collegare) |
| Risposta del modello in formato fisso | uguale per ogni fornitore, facile da verificare | "function calling" (diverso per ogni fornitore) |
| Passi piccoli ogni 20' | resta nei limiti gratuiti, si riprende da solo dopo un errore | un unico aggiornamento lungo di notte |
| Leaflet + mappe CARTO/OpenStreetMap | leggero, nessuna chiave | Google Maps (a pagamento oltre soglia) |
| React PWA | stesso codice dentro Capacitor per l'App Store | app nativa subito (99 €/anno + revisione) |

## 4. Verifica
- Test automatici (`npm test`): date dai link social, doppioni, weekend, gusti, varietà.
- Prova reale in locale: bacheca di Londra e Milano riempite con le chiavi vere, scheda, mappa, assistente, condivisione.

## 5. Non ancora fatto
- Pubblicazione su Cloudflare e repository GitHub (serve l'accesso dell'utente).
- Adattatore Claude via API (il punto d'innesto è `worker/llm.ts`).
- Fonti in più: Europeana e Ticketmaster (servono chiavi gratuite), API dei musei, account Instagram scelti.
