/* errori-leggibili.js — il perché di un errore tecnico, detto in italiano
   (01/12/2026, regola dell'utente: «quando esce un alert al tecnico […] che venga spiegato il motivo per cui
   c'è questo avviso, questo blocco»).

   Gli avvisi scritti dall'app e dal database dicono già il motivo (elenco di ciò che manca alla chiusura,
   incarico di un altro tecnico, visita fuori procedura…). Restavano muti gli errori TECNICI, che arrivavano al
   tecnico così come li scrive il browser o il database, in inglese: «Errore: Failed to fetch» in un cantiere
   senza campo, «new row violates row-level security policy», «JWT expired» dopo una pausa del telefono.
   toast() (index.html) passa ogni messaggio d'errore e d'avviso da qui: se riconosce un errore tecnico mette
   davanti il perché e che cosa fare, e lascia in coda il testo originale, che serve alla segreteria.
   Si riconosce solo il TESTO inglese dei messaggi, mai un numero da solo: «429» o «23505» possono essere
   il numero di un verbale o di un incarico. Funzioni pure: le prova test/errori-leggibili.test.cjs. */
(function (root) {
  'use strict';
  const REGOLE = [
    { chi: 'rete', re: /failed to fetch|networkerror|load failed|network request failed|fetch failed|err_internet_disconnected|internet connection appears to be offline/i,
      perche: 'Connessione assente o troppo debole: la richiesta non è arrivata al database. Quello che hai scritto è ancora nella maschera: non chiudere la pagina e riprova quando c\'è campo.' },
    { chi: 'sessione', re: /jwt expired|invalid jwt|jwt could not be decoded|refresh token|auth session missing|not authenticated/i,
      perche: 'La sessione di accesso è scaduta (succede quando il telefono resta a lungo in pausa). Riprova tra qualche secondo, di solito si rinnova da sola; se il messaggio torna, ricarica la pagina e rientra: le bozze già salvate restano.' },
    { chi: 'permesso', re: /row-level security|permission denied|insufficient_privilege/i,
      perche: 'Il database non permette questa operazione al tuo account: è un permesso, non un dato sbagliato nella maschera. Se pensi di doverlo poter fare, scrivi alla segreteria riportando questo messaggio.' },
    { chi: 'doppione', re: /duplicate key|already exists/i,
      perche: 'Nel database c\'è già un dato uguale (un doppione): non è stato scritto una seconda volta.' },
    { chi: 'riferimento', re: /foreign key/i,
      perche: 'Il dato si riferisce a qualcosa che nel database non c\'è più, per esempio un\'impresa, un cantiere o una persona uniti o eliminati nel frattempo: ricarica la pagina e sceglilo di nuovo.' },
    { chi: 'obbligatorio', re: /not-null constraint|null value in column/i,
      perche: 'Manca un dato che il database considera obbligatorio: controlla i campi appena compilati.' },
    { chi: 'formato', re: /check constraint|invalid input syntax|invalid input value|out of range|date\/time field value/i,
      perche: 'Un campo ha un valore che il database non accetta (per esempio una data o un numero scritti in un altro formato): controlla i campi appena modificati.' },
    { chi: 'tempo', re: /statement timeout|canceling statement|timed out|gateway time-?out/i,
      perche: 'Il database ha impiegato troppo a rispondere: riprova tra poco. Non è detto che non abbia scritto niente: ricarica per vedere com\'è prima di rifare.' },
    { chi: 'versione', re: /could not find the function|schema cache|does not exist/i,
      perche: 'La pagina non è allineata al database (di solito perché è aperta da prima di un aggiornamento): ricarica la pagina e riprova.' },
    { chi: 'troppe', re: /too many requests|rate limit/i,
      perche: 'Troppe richieste in poco tempo: aspetta un minuto e riprova.' },
  ];

  /* il perché di un messaggio tecnico, o null se il messaggio non è uno di quelli */
  function spiega(msg) {
    const s = String(msg == null ? '' : msg);
    if (!s) return null;
    for (const r of REGOLE) if (r.re.test(s)) return { chi: r.chi, perche: r.perche };
    return null;
  }

  /* il messaggio da mostrare: il perché davanti, il testo originale in coda; invariato se non è tecnico */
  function conSpiegazione(msg) {
    const s = String(msg == null ? '' : msg);
    const p = spiega(s);
    if (!p || s.indexOf(p.perche) >= 0) return s;
    return p.perche + ' (Messaggio del sistema: ' + s + ')';
  }

  const api = { REGOLE, spiega, conSpiegazione };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ErroriLeggibili = api;
})(typeof window !== 'undefined' ? window : globalThis);
