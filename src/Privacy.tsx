import { Icon } from './ui';

// Informativa privacy: leggibile da tutti, anche prima del codice d'ingresso.
export default function Privacy({ onBack }: { onBack: () => void }) {
  return (
    <div className="page privacy">
      <header className="top slim"><div className="top-row"><button className="icon-btn" onClick={onBack} aria-label="Indietro"><Icon n="back" /></button><h1 className="logo">Privacy</h1></div></header>
      <div className="settings prose">
        <p><i>Ultimo aggiornamento: 14 dicembre 2026</i></p>
        <p>Giro è un progetto personale e gratuito, senza pubblicità e senza scopo di lucro. Questa pagina spiega quali dati usa e perché.</p>

        <h3>Chi è il titolare</h3>
        <p>L'autore dell'app, <b>filippo0000</b> su GitHub. Per qualsiasi domanda o richiesta sui tuoi dati scrivi tramite <a className="link" href="https://github.com/filippo0000/giro/issues" target="_blank" rel="noreferrer">GitHub</a> o direttamente a chi ti ha invitato.</p>

        <h3>Cosa raccogliamo</h3>
        <ul>
          <li><b>Un codice anonimo</b> creato a caso dal tuo browser: serve a riconoscere il tuo dispositivo. Non chiediamo email, telefono né account.</li>
          <li><b>Il nome</b>, solo se lo scrivi nelle Impostazioni.</li>
          <li><b>I tuoi gusti</b>: le schede che salvi, scarti o di cui chiedi "altre così", e quello che l'app impara da queste scelte.</li>
          <li><b>La chat con l'assistente</b>: i messaggi che scrivi e le risposte.</li>
          <li><b>La posizione</b>, solo se la attivi tu: resta sul dispositivo e viene inviata soltanto quando scrivi all'assistente, per calcolare le distanze. Non la salviamo. Se dici all'assistente da dove parti (per esempio l'hotel), lo ricorda come "punto di partenza" e lo vedi nelle Impostazioni.</li>
          <li><b>Le liste che condividi</b>, per far funzionare il link che mandi agli amici.</li>
        </ul>

        <h3>Cookie e memoria del browser</h3>
        <p>Giro <b>non usa cookie</b>, né strumenti di statistica o di pubblicità. Nella memoria del browser salva solo dati tecnici necessari: il codice anonimo, il codice d'ingresso e la città scelta. Per questo non serve un banner dei cookie.</p>
        <p>I video di TikTok e Instagram dentro le schede si caricano <b>solo quando tocchi play</b>: da quel momento valgono le regole di privacy di TikTok e Instagram, che possono usare i propri cookie.</p>

        <h3>Con chi li condividiamo</h3>
        <ul>
          <li><b>Cloudflare</b>: ospita l'app e il database dove stanno i dati qui sopra. Come ogni server, riceve il tuo indirizzo IP.</li>
          <li><b>Google Gemini</b>: riceve i messaggi della chat, il tuo nome se l'hai scritto e la posizione se attiva, per generare le risposte. Con il piano gratuito Google può usare questi contenuti per migliorare i propri servizi e farne leggere una parte a revisori umani: <b>non scrivere nella chat dati personali o sensibili</b>.</li>
          <li><b>Servizi di ricerca</b> (Tavily, Serper): ricevono le domande di ricerca, non i tuoi dati.</li>
          <li><b>OpenStreetMap</b>: fornisce le mappe e riceve il tuo indirizzo IP quando le apri.</li>
        </ul>
        <p>Non vendiamo né cediamo i dati a nessun altro.</p>

        <h3>Perché li usiamo</h3>
        <p>Solo per far funzionare l'app: mostrarti schede adatte a te, ricordare cosa hai salvato e rispondere in chat. La base giuridica è l'esecuzione del servizio che chiedi usando l'app.</p>

        <h3>Per quanto tempo</h3>
        <p>Finché usi l'app. Puoi cancellare tutto in qualsiasi momento.</p>

        <h3>I tuoi diritti</h3>
        <p>Puoi vedere i gusti che l'app ha imparato nelle Impostazioni, cancellare la chat dall'assistente e <b>cancellare tutti i tuoi dati</b> con il pulsante "Elimina i miei dati" nelle Impostazioni. Puoi anche chiedere accesso, correzione o cancellazione al titolare e, se pensi che i tuoi dati siano trattati male, rivolgerti al Garante per la protezione dei dati personali (garanteprivacy.it).</p>
      </div>
    </div>
  );
}
