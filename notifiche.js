/* ============================================================
   NOTIFICHE SUL TELEFONO E APP INSTALLABILE
   (17/09/2026, chiesto dall'utente)

   Il gestionale si può aggiungere alla schermata Home (manifest +
   sw.js) e chi vuole attiva le notifiche SU QUEL DISPOSITIVO: nuovo
   incarico, avviso del coordinatore, risposta dell'ufficio a una
   segnalazione, fattura pagata; al coordinatore anche fattura da
   approvare e nuovo cantiere critico.

   Regole tenute ferme:
   · si AFFIANCANO alle mail, non le sostituiscono: ognuno le attiva
     sul proprio telefono e può non farlo;
   · il testo è fisso e senza nomi (lo scrive il database): una
     notifica si legge sulla schermata di blocco;
   · il service worker NON mette niente in cache (vedi sw.js);
   · l'iscrizione è legata all'account con cui si è entrati: la salva
     la funzione push-visite dopo aver verificato l'accesso. Se sullo
     stesso telefono entra un'altra persona, l'iscrizione passa a lei.

   Su iPhone le notifiche arrivano SOLO se l'app è stata aggiunta alla
   Home (è una regola di Apple): il riquadro lo spiega.

   Script classico: usa window.sb, window.S e window.toast.
   ============================================================ */

(function () {
  const FUNZIONE = 'https://utdantrfugnmqsuujxbe.supabase.co/functions/v1/push-visite';
  const $ = (id) => document.getElementById(id);
  const avviso = (msg, tipo) => (window.toast ? window.toast(msg, tipo) : alert(msg));

  const ua = navigator.userAgent || '';
  const iPhone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const installata = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const dispositivo = iPhone ? 'iphone' : /Android/.test(ua) ? 'android' : /Mobi/.test(ua) ? 'altro' : 'computer';
  const supportate = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  let registrazione = null;
  let installaEvento = null;   /* Android/Chrome: l'invito a installare, da mostrare su un nostro pulsante */
  let riallineata = false;
  let riallineoRitentato = false;   // (05/12/2026) un secondo tentativo, se il primo non riesce

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js?v=3').then((r) => { registrazione = r; }).catch((e) => console.warn('[notifiche] service worker:', e));
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data && ev.data.tipo === 'apri-vista') apriVista(ev.data.vista);
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installaEvento = e; disegna().catch(() => {}); });
  window.addEventListener('appinstalled', () => { installaEvento = null; disegna().catch(() => {}); });

  /* dalla notifica alla pagina giusta: ?vista=incarichi all'apertura, o il messaggio del service worker */
  function apriVista(vista) {
    if (!/^[a-z]+$/.test(String(vista || ''))) return;
    let tentativi = 0;
    const prova = () => {
      const b = document.querySelector(`nav button[data-view="${vista}"]`);
      if (window.S && window.S.user && b && b.style.display !== 'none') { b.click(); return; }
      if (++tentativi < 120) setTimeout(prova, 500);   /* aspetta l'accesso, fino a un minuto */
    };
    prova();
  }
  /* (13/10/2026) dal promemoria «verbali da inviare»: ?vista=lista&dainviare=1 accende il filtro
     «✉️ Da inviare» quando l'elenco l'ha disegnato (compare solo se ce n'è almeno uno) */
  function accendiDaInviare() {
    let tentativi = 0;
    const prova = () => {
      const b = document.getElementById('q-dainviare');
      if (window.S && window.S.user && b && b.style.display !== 'none') { if (!b.classList.contains('on')) b.click(); return; }
      if (++tentativi < 240) setTimeout(prova, 500);   /* aspetta l'accesso e l'elenco, fino a due minuti */
    };
    prova();
  }
  try {
    const qs = new URLSearchParams(location.search);
    const v = qs.get('vista');
    if (v) {
      apriVista(v);
      if (v === 'lista' && qs.get('dainviare') === '1') accendiDaInviare();
      history.replaceState(null, '', location.pathname + location.hash);
    }
  } catch (e) { /* un indirizzo strano non ferma l'app */ }

  const daB64u = (t) => {
    let s = String(t).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  };

  async function chiama(corpo) {
    const { data } = await window.sb.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error('accedi prima al gestionale');
    const r = await fetch(FUNZIONE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || ('errore ' + r.status));
    return j;
  }

  async function iscrizioneAttuale() {
    if (!supportate) return null;
    const reg = registrazione || await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }

  /* Si iscrive e lo dice al server. Se il server non la salva, il browser non
     deve credersi iscritto: si disiscrive e si segnala. */
  /* ⚠️ 18/09/2026 - Una iscrizione alla volta. Il riquadro si ridisegna da
     piu' punti quasi insieme (apertura della Dashboard, invito a installare):
     due chiamate vedevano entrambe «nessuna iscrizione» e ne creavano DUE,
     con indirizzi diversi, nello stesso secondo (visto nel database: quattro
     coppie in un giorno). Chi arriva secondo aspetta la prima e ne prende
     il risultato. */
  let iscrizioneInCorso = null;
  function sottoscrivi(motivo) {
    if (!iscrizioneInCorso) iscrizioneInCorso = sottoscriviDavvero(motivo || 'attiva').finally(() => { iscrizioneInCorso = null; });
    return iscrizioneInCorso;
  }

  /* ⚠️ 23/09/2026 - Le iscrizioni RINASCONO: 9 righe in 5 giorni per un solo
     account, e la correzione del 18/09 nascondeva il sintomo senza dire la
     causa. Da oggi ogni iscrizione porta al server PERCHÉ nasce e da dove
     (motivo, pagina, app installata o browser, storage persistente, browser),
     e l'indirizzo precedente di questo browser, così la riga vecchia viene
     sostituita invece di accumularsi. Si chiede anche lo storage persistente:
     senza, Android può cancellare i dati del sito quando lo spazio scarseggia,
     e con i dati se ne va la sottoscrizione. */
  const CHIAVE_ENDPOINT = 'visite.notifiche.endpoint';
  const CHIAVE_FLAG = 'visite.notifiche.attivateUnaVolta';
  const leggi = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const scrivi = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  async function datiDiagnostici(motivo) {
    let persistente = null;
    try {
      if (navigator.storage && navigator.storage.persist) {
        persistente = await navigator.storage.persist();   /* chiede; se già concesso torna true */
      }
    } catch (e) { persistente = null; }
    return {
      motivo,
      origine: location.origin + location.pathname,
      installata,
      persistente,
      user_agent: String(ua).slice(0, 300),
      precedente: leggi(CHIAVE_ENDPOINT) || undefined,
    };
  }

  async function sottoscriviDavvero(motivo) {
    const reg = registrazione || await navigator.serviceWorker.ready;
    let iscr = await reg.pushManager.getSubscription();
    if (!iscr) {
      const j = await (await fetch(FUNZIONE)).json();
      if (!j.chiave) throw new Error('chiave delle notifiche non disponibile');
      iscr = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: daB64u(j.chiave) });
    }
    try {
      const diag = await datiDiagnostici(motivo);
      if (diag.precedente === iscr.endpoint) delete diag.precedente;
      await chiama(Object.assign({ azione: 'iscrivi', iscrizione: iscr.toJSON(), dispositivo }, diag));
    } catch (e) {
      await iscr.unsubscribe().catch(() => {});
      throw e;
    }
    scrivi(CHIAVE_FLAG, '1');
    scrivi(CHIAVE_ENDPOINT, iscr.endpoint);
    return iscr;
  }

  /* ⚠️ 18/09/2026 - La sottoscrizione sparisce, il permesso no.
     Sul telefono dell'utente il riquadro tornava a chiedere «Attiva» a ogni
     apertura: il browser perde la sottoscrizione (dati del sito ripuliti,
     service worker reinstallato) mentre il permesso resta concesso. Se il
     permesso c'è, non si chiede niente: ci si riscrive in silenzio.
     23/09: e si dice al server QUALE dei due casi è. Se il localStorage è
     vuoto il telefono ha cancellato i dati del sito; se è pieno e manca
     solo la sottoscrizione, è sparita lei sola (service worker, servizio
     di notifica): due cause diverse, due rimedi diversi. */
  async function riprendiInSilenzio() {
    if (!supportate || Notification.permission !== 'granted') return null;
    const motivo = leggi(CHIAVE_FLAG) === '1' ? 'ripresa-iscrizione-persa' : 'ripresa-dati-persi';
    try { return await sottoscrivi(motivo); }
    catch (e) { console.warn('[notifiche] riscrizione in silenzio:', e.message || e); return null; }
  }

  async function attiva(btn) {
    btn.disabled = true;
    try {
      const permesso = await Notification.requestPermission();
      if (permesso !== 'granted') { avviso('Permesso non concesso: le notifiche restano spente su questo dispositivo.', 'err'); return; }
      await sottoscrivi('attiva');
      avviso('Notifiche attive su questo dispositivo. Prova con «Mandami una prova».', 'ok');
    } catch (e) {
      avviso('Notifiche non attivate: ' + (e.message || e), 'err');
    } finally {
      btn.disabled = false;
      disegna().catch(() => {});
    }
  }

  async function disattiva(btn) {
    btn.disabled = true;
    try {
      const iscr = await iscrizioneAttuale();
      if (iscr) {
        await chiama({ azione: 'cancella', endpoint: iscr.endpoint }).catch(() => {});
        await iscr.unsubscribe();
      }
      scrivi(CHIAVE_FLAG, null); scrivi(CHIAVE_ENDPOINT, null);   /* spente di proposito: non è il telefono che ha fatto pulizia */
      avviso('Notifiche spente su questo dispositivo.', 'ok');
    } catch (e) { avviso('Non riuscito: ' + (e.message || e), 'err'); } finally { btn.disabled = false; disegna().catch(() => {}); }
  }

  /* La prova non si ferma a «spedita»: aspetta la ricevuta di ritorno di QUESTO dispositivo
     (la manda il service worker quando la notifica arriva) e scrive nel riquadro che cosa è
     successo davvero. «Spedita» e «arrivata» sono due fatti diversi. */
  let esitoProva = '';
  async function prova(btn) {
    btn.disabled = true;
    try {
      const iscr = await iscrizioneAttuale();
      const endpoint = iscr && iscr.endpoint;
      const prima = endpoint ? ((await chiama({ azione: 'stato', endpoint }).catch(() => ({}))).questo || {}).ultima_ricezione_il : null;
      const j = await chiama({ azione: 'prova' });
      if (!j.consegnate) {
        esitoProva = '&#9888; La prova non è stata presa in carico dal servizio di notifica: spegni e riattiva le notifiche su questo dispositivo.';
        return;
      }
      esitoProva = '&#8987; Prova spedita: aspetto la conferma da questo dispositivo…';
      if ($('ntf-esito')) { $('ntf-esito').innerHTML = esitoProva; $('ntf-esito').style.display = ''; }
      let q = null;
      for (let i = 0; i < 8 && endpoint; i++) {
        await new Promise((ok) => setTimeout(ok, 2500));
        q = (await chiama({ azione: 'stato', endpoint }).catch(() => ({}))).questo || null;
        if (q && q.ultima_ricezione_il && q.ultima_ricezione_il !== prima) break;
        q = null;
      }
      if (q && q.ultima_ricezione_esito === 'mostrata') {
        esitoProva = '&#9989; <b>Questo dispositivo ha ricevuto la notifica e l\'ha mostrata.</b> Se non la vedi, è il dispositivo che la nasconde: abbassa la tendina delle notifiche; poi controlla in Impostazioni &rarr; Notifiche che quelle di <b>Chrome</b> (o dell\'app <b>Visite</b>) siano attive e non «silenziose», e che non sia acceso «Non disturbare».';
      } else if (q) {
        esitoProva = '&#9888; La notifica è arrivata a questo dispositivo ma <b>non è stata mostrata</b>: ' + String(q.ultima_ricezione_esito || '').replace(/[<>&]/g, ' ') + '. Segnalalo alla segreteria.';
      } else {
        esitoProva = '&#9888; La prova è partita, ma <b>questo dispositivo non ha ancora confermato di averla ricevuta</b>. Quasi sempre è una modalità del telefono che ferma le notifiche: <b>modalità relax, Non disturbare, modalità riposo o risparmio energetico</b>. Toglila e riprova. Se non basta, togli le restrizioni di batteria a Chrome (Impostazioni &rarr; App &rarr; Chrome &rarr; Batteria &rarr; «Senza restrizioni»).';
      }
    } catch (e) { esitoProva = '&#9888; Prova non spedita: ' + String(e.message || e).replace(/[<>&]/g, ' '); } finally { btn.disabled = false; disegna().catch(() => {}); }
  }

  /* lo stesso telefono, un'altra persona: l'iscrizione segue chi è entrato adesso. Una volta per sessione. */
  async function riallinea(iscr) {
    if (riallineata || !iscr) return;
    riallineata = true;
    try {
      const diag = await datiDiagnostici('rinnovo');
      if (diag.precedente === iscr.endpoint) delete diag.precedente;
      await chiama(Object.assign({ azione: 'iscrivi', iscrizione: iscr.toJSON(), dispositivo }, diag));
      scrivi(CHIAVE_ENDPOINT, iscr.endpoint);
    } catch (e) {
      console.warn('[notifiche] riallineamento:', e.message || e);
      /* (05/12/2026, controllo di coerenza C6) un database lento non deve lasciare il telefono
         intestato alla persona di prima per tutta la sessione: si riprova una volta, fra un minuto */
      if (!riallineoRitentato) {
        riallineoRitentato = true;
        setTimeout(() => { riallineata = false; riallinea(iscr); }, 60000);
      }
    }
  }

  async function disegna() {
    const box = $('dash-notifiche');
    if (!box || !window.sb || !(window.S && window.S.user)) return;
    const stile = 'font-size:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 12px;border-radius:10px;background:#fff;border:1px solid #eee';
    const installa = installaEvento && !installata ? '<button class="btn-outline btn-sm" id="ntf-installa">&#128242; Installa l\'app</button>' : '';
    let html = '';
    if (iPhone && !installata) {
      html = `<div style="${stile}"><span style="flex:1;min-width:220px">&#128242; <b>Metti il gestionale sulla Home dell'iPhone</b>: tocca <b>Condividi</b> (il quadrato con la freccia) e poi <b>«Aggiungi alla schermata Home»</b>. Aprendolo da lì potrai attivare anche le <b>notifiche</b>.</span></div>`;
    } else if (!supportate) {
      html = installa ? `<div style="${stile}"><span style="flex:1">Puoi installare il gestionale come app su questo dispositivo.</span>${installa}</div>` : '';
    } else if (Notification.permission === 'denied') {
      html = `<div style="${stile}"><span style="flex:1;min-width:220px">&#128277; Le notifiche sono <b>bloccate</b> per questo sito: si riattivano dalle impostazioni del browser (il lucchetto accanto all'indirizzo).</span>${installa}</div>`;
    } else {
      let iscr = await iscrizioneAttuale().catch(() => null);
      if (!iscr) iscr = await riprendiInSilenzio();
      if (iscr && Notification.permission === 'granted') {
        riallinea(iscr);
        html = `<div style="${stile};color:#2d7a06"><span style="flex:1;min-width:200px">&#128276; Notifiche <b>attive</b> su questo dispositivo.</span>
          <button class="btn-outline btn-sm" id="ntf-prova">Mandami una prova</button>
          <button class="btn-outline btn-sm" id="ntf-spegni">Spegni</button>${installa}
          <div id="ntf-esito" style="flex-basis:100%;color:#333;line-height:1.45;${esitoProva ? '' : 'display:none'}">${esitoProva}</div></div>`;
      } else {
        /* Il permesso e' tornato daccapo, ma su questo telefono le notifiche erano
           state attivate: non le abbiamo spente noi, le ha cancellate il telefono
           insieme ai dati del sito. Dirlo, invece di far finta che sia la prima volta. */
        let riattiva = false;
        try { riattiva = Notification.permission === 'default' && localStorage.getItem('visite.notifiche.attivateUnaVolta') === '1'; } catch (e) {}
        html = riattiva
          ? `<div style="${stile}"><span style="flex:1;min-width:220px">&#128276; Le notifiche su questo dispositivo <b>si sono spente</b>: il telefono ha cancellato i dati del sito, e con loro il permesso. Succede quando il browser è impostato per cancellare i dati alla chiusura${installata ? '' : ", oppure quando il gestionale si apre dal browser invece che dall'app installata"}.</span>
          <button class="btn-primary btn-sm" id="ntf-attiva">Riattiva le notifiche</button>${installa}</div>`
          : `<div style="${stile}"><span style="flex:1;min-width:220px">&#128276; Vuoi sapere subito quando ti arriva un <b>incarico</b>, un <b>avviso</b> o una <b>risposta dell'ufficio</b>? Le mail restano: questo è in più, e vale per questo dispositivo.</span>
          <button class="btn-primary btn-sm" id="ntf-attiva">Attiva le notifiche</button>${installa}</div>`;
      }
    }
    box.innerHTML = html;
    box.style.display = html ? '' : 'none';
    const su = (id, fn) => { const b = $(id); if (b) b.onclick = (ev) => fn(ev.currentTarget); };
    su('ntf-attiva', attiva); su('ntf-spegni', disattiva); su('ntf-prova', prova);
    su('ntf-installa', async () => { if (installaEvento) { installaEvento.prompt(); await installaEvento.userChoice.catch(() => {}); installaEvento = null; disegna().catch(() => {}); } });
  }

  window.notificheBox = disegna;

  /* ── AVVISO AL COORDINATORE A OGNI NUOVO VERBALE (02/10/2026) ──────────
     Chiesto dall'utente: una notifica al coordinatore quando un tecnico
     registra un verbale definitivo, «mettendo la scelta se attivare o no
     nella scheda del coordinatore». L'interruttore sta nella Zona
     Coordinatore e lo possono muovere il coordinatore e la segreteria (lo
     decide il database: coord_avviso_verbali_stato / _imposta). La
     notifica la accoda un trigger sulle visite: qui si accende e si spegne
     soltanto. Nasce SPENTO.
     Un errore di lettura non è «spento»: si dice (regola del 19/09). */
  async function avvisoVerbali() {
    const box = $('adm-avviso-verbali');
    if (!box || !window.sb || !(window.S && window.S.user)) return;
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cornice =(dentro) => `<div class="card" style="border-left:4px solid #565c66"><h3>&#128276; Avviso a ogni nuovo verbale</h3>${dentro}</div>`;
    const { data, error } = await window.sb.rpc('coord_avviso_verbali_stato');
    if (error) {
      box.innerHTML = cornice(`<p style="font-size:12px;color:#c0392b;margin:4px 0">Non sono riuscito a leggere l'impostazione: ${esc(error.message)}</p>`);
      box.style.display = '';
      return;
    }
    if (!data) { box.style.display = 'none'; box.innerHTML = ''; return; }   /* né coordinatore né segreteria */
    const n = Number(data.dispositivi || 0);
    const dispositivi = n > 0
      ? `Il coordinatore ha le notifiche attive su <b>${n}</b> ${n === 1 ? 'dispositivo' : 'dispositivi'}.`
      : '<span style="color:#b35c00">Il coordinatore non ha ancora attivato le notifiche su nessun dispositivo: finch&eacute; non lo fa (riquadro &#128276; in Dashboard) non gli arriva niente.</span>';
    box.innerHTML = cornice(`
      <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px;cursor:pointer;margin:6px 0">
        <input type="checkbox" id="adm-avv-verb" ${data.attivo ? 'checked' : ''} style="margin-top:3px;width:auto">
        <span>Manda una <b>notifica al coordinatore</b> quando un tecnico registra un <b>verbale definitivo</b>.</span>
      </label>
      <div style="font-size:12px;color:#666;margin:6px 0 2px">
        <b>Da sapere</b>
        <ul style="margin:4px 0 0 18px;padding:0;line-height:1.5">
          <li>Arriva <b>una notifica per verbale</b>, quando diventa definitivo: non a ogni salvataggio, e non per le bozze.</li>
          <li>Se due verbali vengono chiusi a <b>meno di due minuti</b> l'uno dall'altro, la notifica &egrave; <b>una sola</b>: aprendo l'elenco delle visite si vedono tutti e due.</li>
          <li>Il testo &egrave; generico, <b>senza nomi</b> (si legge anche a schermo bloccato); toccandola si apre l'elenco delle visite.</li>
          <li>I verbali che registra il coordinatore <b>non gli vengono notificati</b>, e nemmeno quelli caricati con un'importazione.</li>
          <li>Arriva solo sui dispositivi su cui il coordinatore ha <b>attivato le notifiche</b> (riquadro &#128276; in Dashboard). ${dispositivi}</li>
          <li>Se il telefono &egrave; in modalit&agrave; Non disturbare, riposo o risparmio energetico, la notifica pu&ograve; non comparire.</li>
          <li>La casella la possono accendere e spegnere il coordinatore e la segreteria; vale da subito, per i verbali chiusi da quel momento.</li>
        </ul>
      </div>`);
    box.style.display = '';
    const c = $('adm-avv-verb');
    if (c) c.onchange = async () => {
      const vuole = c.checked;
      c.disabled = true;
      const { error: e } = await window.sb.rpc('coord_avviso_verbali_imposta', { p_attivo: vuole });
      c.disabled = false;
      if (e) { c.checked = !vuole; avviso('Impostazione non salvata: ' + e.message, 'err'); return; }
      avviso(vuole ? 'Avviso acceso: al prossimo verbale definitivo parte la notifica al coordinatore.' : 'Avviso spento.', 'ok');
    };
  }
  window.avvisoVerbaliBox = avvisoVerbali;
})();
