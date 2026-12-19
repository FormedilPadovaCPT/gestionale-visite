/* ============================================================
   RAPPORTO DI CONSULENZA E RISPOSTA A QUESITO (19/12/2026)

   Chiesto dall'utente il 19/12/2026: le consulenze affidate ai
   tecnici si fanno dal gestionale, come i verbali, ma con una
   maschera loro, perché non sono visite.

   Due varianti, una numerazione sola («Consulenza n. N/AA-AA»,
   per esercizio 1/10-30/9, NIENTE protocollo in uscita):
   - INCONTRO (in sede dell'impresa, in cantiere, nella nostra
     sede, a distanza): orario, persone presenti, argomenti,
     documenti esaminati, indicazioni, seguito proposto;
   - QUESITO (risposta scritta o al telefono): domanda, risposta,
     norme citate (ognuna controllata sulla fonte vigente),
     argomenti, tempo impiegato.

   Il giro:
   1. dalla pagina Incarichi il tecnico apre la maschera; la
      bozza si salva quante volte vuole (consulenze_rapporti, le
      persone riga per riga in consulenze_rapporti_persone);
   2. «Definitivo e invia» chiama consulenza_definitivo (SQL): dà
      il numero, chiude l'incarico (ore effettive fino alle
      autorizzate) e passa l'esito alla pratica della segreteria;
   3. il PDF si fa qui (jsPDF, firma scansionata del tecnico) e la
      funzione send-rapporto-consulenza lo archivia nel vault e lo
      manda ai presenti spuntati «riceve», con l'ufficio, il
      Coordinatore e il tecnico in copia (e l'Ufficio corsi se il
      seguito è la formazione). I destinatari li legge il server.

   Riapertura e rettifica (19/12/2026, chiesto dall'utente): la
   segreteria riapre un rapporto definitivo col motivo
   (consulenza_riapri); il tecnico, o la segreteria, lo corregge e
   «Definitivo e invia» lo rimanda come RETTIFICA: stesso numero,
   versione +1, il PDF e la mail dicono che sostituisce quello di
   prima e quali sezioni sono cambiate; la ricevono anche quelli
   che avevano avuto la versione di prima.

   Foto e allegati (19/12/2026, chiesto dall'utente): stanno su
   Drive, nella cartella del rapporto, non su Supabase; li carica e
   li legge la funzione send-rapporto-consulenza («azione»). Le foto
   vanno nel PDF con la didascalia (ridotte qui a 1600 px), i
   documenti spuntati «alla mail» in allegato alla mail.

   Disegno: proposte_grafiche/2026_12_19_consulenze-nel-gestionale.html
   ============================================================ */

(function () {
  const $ = (id) => document.getElementById(id);
  const esc_ = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const dIt = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
  const hm = (t) => (t ? String(t).slice(0, 5).replace(/^0/, '') : '');
  const emailOk = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
  const oggi = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const LUOGHI = {
    sede_impresa: "Sede dell'impresa", cantiere: 'In cantiere',
    sede_formedil: 'Sede di FORMEDIL PADOVA', distanza: 'A distanza (videochiamata o telefono)',
  };

  let inc = null;          // l'incarico
  let rap = null;          // il rapporto salvato (null = mai salvato)
  let tipo = null;         // 'incontro' | 'quesito'
  let tec = null;          // il tecnico dell'incarico (nome, firma)
  let richiesta = null;    // i dati della pratica della segreteria (consulenza_dati_richiesta)
  let voci = { argomento: [], documento: [], ruolo: [] };
  let persone = [];        // righe in maschera: {id?, persona_id, nome, cognome, ruolo, ruolo_altro, organizzazione, impresa_id, email, riceve}
  let personeOrig = [];    // come erano nel database all'apertura: per salvare riga per riga
  let argomenti = [];      // [{codice, testo}]
  let documenti = [];      // ['dvr', …]
  let norme = [];          // [{rif, vigente}]
  let logoImg = null;
  let allegati = [];       // foto e documenti del rapporto (consulenze_rapporti_allegati)
  let allegatiOrig = [];   // per salvare solo didascalie e spunte cambiate
  const fotoB64 = {};      // id → data URL, per miniature e PDF
  let invii = [];          // gli invii fatti (consulenze_rapporti_invii): la rettifica si confronta con l'ultimo
  let riaperti = null;     // incarichi con il rapporto riaperto dalla segreteria (per il pulsante)
  let storici = new Map(); // incarico → tipo, per i rapporti dello storico: in Access il tipo può mancare o essere doppio
  let riapertiInCorso = false;

  /* ── quali incarichi ── */
  function tipoDa(r) {
    const t = String(r?.tipo_richiesta || '').trim().toLowerCase();
    if (!t || t.includes(';')) return null;
    if (/^consulenza in (sede impresa|cantiere|sede cpt)/.test(t)) return 'incontro';
    if (t === 'informazioni' || /^consulenza telefonica/.test(t) || /^quesito/.test(t)) return 'quesito';
    return null;
  }
  /* il tipo dell'incarico: quello di Access, o quello del rapporto dello storico già ricostruito */
  function tipoIncarico(r) {
    const t = tipoDa(r);
    if (t) return t;
    if (riaperti === null) caricaRiaperti();
    return storici.get(r?.id) || null;
  }
  const mio = (r) => !!(r?.tecnico_email && window.S?.user?.email
    && String(r.tecnico_email).toLowerCase() === String(S.user.email).toLowerCase());

  /* i rapporti riaperti dalla segreteria: l'incarico è già eseguito, ma il tecnico deve correggere */
  function caricaRiaperti() {
    if (riapertiInCorso || !window.sb) return;
    riapertiInCorso = true;
    sb.from('consulenze_rapporti').select('incarico_id,stato,tipo').in('stato', ['riaperto', 'storico']).then(({ data, error }) => {
      riapertiInCorso = false;
      if (error) { console.warn('rapporti riaperti e storici non letti:', error.message); riaperti = riaperti || new Set(); return; }
      const nuovo = new Set((data || []).filter((x) => x.stato === 'riaperto').map((x) => x.incarico_id));
      const sto = new Map((data || []).filter((x) => x.stato === 'storico').map((x) => [x.incarico_id, x.tipo]));
      const cambiato = !riaperti || nuovo.size !== riaperti.size || [...nuovo].some((x) => !riaperti.has(x))
        || sto.size !== storici.size || [...sto.keys()].some((x) => !storici.has(x));
      riaperti = nuovo; storici = sto;
      if (cambiato && (nuovo.size || sto.size) && typeof window.renderIncarichi === 'function') window.renderIncarichi();
    });
  }

  /* il pulsante nella scheda dell'incarico (index.html, renderIncarichi) */
  function pulsante(r) {
    const t = tipoIncarico(r);
    if (!t) return '';
    if (riaperti === null) caricaRiaperti();
    if (r.stato !== 'aperto' && riaperti?.has(r.id) && (mio(r) || window.__isSegreteria)) {
      return '<button class="btn-primary btn-sm" onclick="ConsRapp.apri(' + r.id + ')" data-aiuto="La segreteria ha riaperto il rapporto: correggilo e rimandalo. Parte come rettifica, con lo stesso numero, anche a chi aveva ricevuto la versione di prima.">✏️ Correggi il rapporto</button>';
    }
    if (r.stato === 'aperto') {
      if (!mio(r)) return '';
      return '<button class="btn-primary btn-sm" onclick="ConsRapp.apri(' + r.id + ')" data-aiuto="'
        + (t === 'quesito'
          ? "Scrivi la risposta: diventa un PDF numerato che parte all'impresa con l'ufficio in copia. L'incarico si chiude da solo."
          : "Compila il rapporto dell'incontro: persone, argomenti, indicazioni. Con «Definitivo e invia» prende il numero, parte all'impresa e chiude l'incarico.")
        + '">' + (t === 'quesito' ? '✍️ Rispondi al quesito' : '📝 Fai la consulenza') + '</button>';
    }
    return '<a href="#" style="font-size:11px" onclick="ConsRapp.apri(' + r.id + ');return false">📄 rapporto</a>';
  }

  /* ── la finestra: si costruisce una volta, qui, per non gonfiare index.html ── */
  function finestra() {
    if ($('modal-cons-rapp')) return;
    const css = document.createElement('style');
    css.textContent = `
      #modal-cons-rapp .cr-sez{margin-top:14px;border-top:1px solid #eee;padding-top:10px}
      #modal-cons-rapp .cr-sez h4{margin:0 0 6px;font-size:13px;color:#2c2c2a;text-transform:uppercase;letter-spacing:.04em}
      #modal-cons-rapp .cr-aiuto{font-size:11px;color:#888;margin:-2px 0 6px}
      #modal-cons-rapp .cr-chips{display:flex;flex-wrap:wrap;gap:6px}
      #modal-cons-rapp .cr-chip{border:1px solid #d6d3cc;background:#fff;border-radius:16px;padding:6px 11px;font-size:12.5px;cursor:pointer;min-height:32px}
      #modal-cons-rapp .cr-chip[aria-pressed="true"]{background:#e7500f;border-color:#e7500f;color:#fff}
      #modal-cons-rapp .cr-arg{margin-top:6px;background:#fff8f3;border-left:3px solid #e7500f;border-radius:0 6px 6px 0;padding:6px 9px}
      #modal-cons-rapp .cr-arg label{font-size:12px;font-weight:600;color:#2c2c2a}
      #modal-cons-rapp .cr-pers{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;border:1px solid #eee;border-radius:8px;padding:8px;margin-bottom:6px;background:#fafafa}
      #modal-cons-rapp .cr-pers input,#modal-cons-rapp .cr-pers select{width:100%;font-size:13px}
      #modal-cons-rapp .cr-pers .cr-pers-azioni{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;font-size:12px}
      #modal-cons-rapp .cr-norma{display:flex;gap:6px;align-items:center;margin-bottom:5px}
      #modal-cons-rapp .cr-norma input[type=text]{flex:1}
      #modal-cons-rapp .cr-ris{border:1px solid #e6e6e6;border-radius:6px;background:#fff;max-height:180px;overflow:auto}
      #modal-cons-rapp .cr-ris button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #f0f0f0;background:#fff;padding:7px 9px;font-size:12.5px;cursor:pointer}
      #modal-cons-rapp .cr-ris button:hover{background:#fff1e8}
      #modal-cons-rapp .cr-sto{background:#f2f3f5;border:1px solid #565c66;border-radius:6px;padding:8px 10px;font-size:12.5px;color:#2c2f35;margin-bottom:8px}
      #modal-cons-rapp .cr-sto ul{margin:4px 0 0 18px;padding:0}
      #modal-cons-rapp .cr-def{background:#eef7dd;border:1px solid #95C22F;border-radius:6px;padding:8px 10px;font-size:12.5px;color:#456b12;margin-bottom:8px}
      #modal-cons-rapp .cr-riap{background:#fff4e5;border:1px solid #e7500f;border-radius:6px;padding:8px 10px;font-size:12.5px;color:#7a3a00;margin-bottom:8px}
      #modal-cons-rapp .cr-alle{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:8px}
      #modal-cons-rapp .cr-foto{border:1px solid #eee;border-radius:8px;padding:6px;background:#fafafa;font-size:12px}
      #modal-cons-rapp .cr-foto .cr-mini{width:100%;height:100px;object-fit:cover;border-radius:5px;background:#eee;display:block}
      #modal-cons-rapp .cr-foto label{display:block;font-size:11.5px;color:#565c66;margin-top:5px}
      #modal-cons-rapp .cr-foto input{width:100%;box-sizing:border-box;font-size:13px;margin-top:2px}
      #modal-cons-rapp .cr-togli{background:none;border:1px solid transparent;color:#c0392b;font:inherit;font-size:12.5px;padding:4px 8px;border-radius:6px;cursor:pointer;margin-top:4px}
      #modal-cons-rapp .cr-togli:hover,#modal-cons-rapp .cr-togli:focus-visible{border-color:#c0392b}
      @media (pointer:coarse){#modal-cons-rapp .cr-togli{min-height:44px;min-width:64px}#modal-cons-rapp .cr-doc label{min-height:44px;display:inline-flex;align-items:center;gap:6px}}
      #modal-cons-rapp .cr-doc{display:flex;gap:8px;align-items:center;border:1px solid #eee;border-radius:8px;padding:6px 9px;background:#fafafa;font-size:12.5px;margin-bottom:5px;flex-wrap:wrap}
      #modal-cons-rapp .cr-doc .cr-doc-nome{flex:1;min-width:160px;word-break:break-all}
      @media (max-width:640px){#modal-cons-rapp .cr-pers{grid-template-columns:1fr 1fr}}`;
    document.head.appendChild(css);
    const box = document.createElement('div');
    box.className = 'modal-overlay hidden';
    box.id = 'modal-cons-rapp';
    box.innerHTML = `
  <div class="modal-box" style="max-width:720px">
    <h3 id="cr-titolo">Consulenza</h3>
    <div id="cr-sto"></div>
    <div id="cr-def"></div>
    <div id="cr-riap"></div>
    <div id="cr-info" style="font-size:12px;color:#555;background:#f7f7f7;border-radius:6px;padding:8px 10px;margin-bottom:6px"></div>

    <div class="cr-sez" id="cr-sez-quando">
      <h4 id="cr-h-quando">Quando e dove</h4>
      <div class="row">
        <div class="field" style="flex:0 0 150px"><label for="cr-data" id="cr-l-data">Data</label><input type="date" id="cr-data"></div>
        <div class="field cr-solo-inc" style="flex:0 0 105px"><label for="cr-dalle">Dalle</label><input type="time" id="cr-dalle" step="300"></div>
        <div class="field cr-solo-inc" style="flex:0 0 105px"><label for="cr-alle">Alle</label><input type="time" id="cr-alle" step="300"></div>
        <div class="field cr-solo-que" style="flex:0 0 150px"><label for="cr-minuti">Tempo impiegato (minuti)</label><input type="number" id="cr-minuti" min="5" step="5"></div>
        <div class="field cr-solo-que"><label for="cr-modo">Come hai risposto</label>
          <select id="cr-modo"><option value="">— scegli —</option><option value="scritto">Per iscritto</option><option value="telefono">Al telefono, poi per iscritto</option></select></div>
      </div>
      <div id="cr-durata" class="cr-aiuto cr-solo-inc"></div>
      <div class="row cr-solo-inc">
        <div class="field"><label for="cr-luogo">Luogo</label>
          <select id="cr-luogo"><option value="">— scegli —</option><option value="sede_impresa">Sede dell'impresa</option><option value="cantiere">In cantiere</option><option value="sede_formedil">Sede di FORMEDIL PADOVA</option><option value="distanza">A distanza (videochiamata o telefono)</option></select></div>
        <div class="field"><label for="cr-indirizzo">Indirizzo</label><input type="text" id="cr-indirizzo"></div>
        <div class="field" style="flex:0 0 170px"><label for="cr-comune">Comune</label><input type="text" id="cr-comune"></div>
      </div>
    </div>

    <div class="cr-sez cr-solo-que">
      <h4>Il quesito e la risposta</h4>
      <div class="field"><label for="cr-quesito">Quesito</label><textarea id="cr-quesito" rows="3" style="width:100%"></textarea></div>
      <div class="field"><label for="cr-risposta">Risposta</label><textarea id="cr-risposta" rows="7" style="width:100%"></textarea></div>
      <label style="font-size:12px;font-weight:600">Norme citate</label>
      <div class="cr-aiuto">Una norma non si cita a memoria: spunta «vigente» dopo averla controllata sulla fonte ufficiale (Normattiva, INL).</div>
      <div id="cr-norme"></div>
      <button type="button" class="btn-outline btn-sm" id="cr-norma-add">+ norma</button>
    </div>

    <div class="cr-sez">
      <h4 id="cr-h-persone">Persone presenti</h4>
      <div class="cr-aiuto" id="cr-aiuto-persone">Chi ha la spunta «riceve» e l'indirizzo e-mail riceve il rapporto.</div>
      <div id="cr-persone"></div>
      <div class="row" style="align-items:flex-end">
        <div class="field"><label for="cr-cerca">Cerca in anagrafica (cognome)</label><input type="search" id="cr-cerca" autocomplete="off" placeholder="almeno 3 lettere"></div>
        <div class="field" style="flex:0 0 auto"><button type="button" class="btn-outline btn-sm" id="cr-pers-add">+ persona a mano</button></div>
      </div>
      <div class="cr-ris" id="cr-ris" hidden></div>
    </div>

    <div class="cr-sez">
      <h4>Argomenti</h4>
      <div class="cr-aiuto">Servono alle statistiche: tocca quelli trattati e scrivi in una riga che cosa si è detto.</div>
      <div class="cr-chips" id="cr-argomenti"></div>
      <div id="cr-arg-testi"></div>
    </div>

    <div class="cr-sez cr-solo-inc">
      <h4>Documenti esaminati</h4>
      <div class="cr-chips" id="cr-documenti"></div>
      <div class="field" style="margin-top:6px"><label for="cr-doc-altro">Altri documenti</label><input type="text" id="cr-doc-altro"></div>
    </div>

    <div class="cr-sez cr-solo-inc">
      <h4>Indicazioni</h4>
      <div class="field"><textarea id="cr-indicazioni" rows="4" style="width:100%" aria-label="Indicazioni date"></textarea></div>
    </div>

    <div class="cr-sez">
      <h4>Foto e allegati</h4>
      <div class="cr-aiuto">Le foto vanno nel PDF, con la didascalia; i documenti spuntati «alla mail» partono in allegato. I file stanno su Drive, nella cartella del rapporto.</div>
      <div class="cr-alle" id="cr-foto"></div>
      <div id="cr-doc"></div>
      <input type="file" id="cr-file-foto" accept="image/jpeg,image/png" multiple hidden>
      <input type="file" id="cr-file-doc" accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv,.jpg,.jpeg,.png" multiple hidden>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn-outline btn-sm" id="cr-foto-add" data-aiuto="Carica una o più foto (JPEG o PNG) nella cartella del rapporto su Drive. Vanno nel PDF con la didascalia. Prima salva la bozza, se non l'hai ancora salvata.">📷 Aggiungi foto</button>
        <button type="button" class="btn-outline btn-sm" id="cr-doc-add" data-aiuto="Carica un documento (PDF, Word, Excel, testo, immagine; al massimo 8 MB) nella cartella del rapporto su Drive. Spuntato «alla mail», parte in allegato.">📎 Aggiungi documento</button>
        <span id="cr-carica-stato" class="cr-aiuto" style="margin:0"></span>
      </div>
    </div>

    <div class="cr-sez" id="cr-sez-nota-rett" hidden>
      <h4>Nota della rettifica</h4>
      <div class="cr-aiuto">Facoltativa: la leggono i destinatari nella mail, sotto l'elenco delle sezioni cambiate.</div>
      <div class="field"><textarea id="cr-nota-rett" rows="2" style="width:100%" aria-label="Nota della rettifica per i destinatari"></textarea></div>
    </div>

    <div class="cr-sez">
      <h4>Seguito proposto</h4>
      <div class="field"><label style="font-weight:400"><input type="checkbox" id="cr-seg-form"> Formazione <span class="cr-aiuto">(l'Ufficio corsi va in copia della mail)</span></label>
        <input type="text" id="cr-seg-form-t" placeholder="quale corso, per chi"></div>
      <div class="field"><label style="font-weight:400"><input type="checkbox" id="cr-seg-sop"> Sopralluogo in cantiere <span class="cr-aiuto">(lo decide la segreteria)</span></label>
        <div class="row"><div class="field" style="flex:0 0 150px"><input type="date" id="cr-seg-sop-d" aria-label="Data proposta"></div>
        <div class="field"><input type="text" id="cr-seg-sop-t" placeholder="quale cantiere, perché"></div></div></div>
      <div class="field"><label style="font-weight:400"><input type="checkbox" id="cr-seg-inc"> Nuovo incontro</label>
        <input type="text" id="cr-seg-inc-t" placeholder="su che cosa"></div>
    </div>

    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap">
      <button class="btn-secondary btn-sm" id="cr-chiudi">Chiudi</button>
      <button class="btn-outline btn-sm" id="cr-riapri" hidden data-aiuto="Riapre il rapporto definitivo perché si possa correggere: chiede il motivo, che resta interno. Il numero non cambia; rimandato, parte come rettifica.">↩️ Riapri per correggere</button>
      <button class="btn-outline btn-sm" id="cr-pdf" data-aiuto="Scarica il PDF così com'è adesso, per rileggerlo. Non salva e non manda niente.">Anteprima PDF</button>
      <button class="btn-outline btn-sm" id="cr-salva" data-aiuto="Salva la bozza: puoi riprenderla quando vuoi. Non dà il numero e non manda niente.">Salva bozza</button>
      <button class="btn-primary btn-sm" id="cr-invia" data-aiuto="Dà il numero al rapporto, chiude l'incarico, archivia il PDF nel vault e lo manda ai destinatari con l'ufficio in copia. Dopo non si modifica più.">✅ Definitivo e invia</button>
      <button class="btn-primary btn-sm" id="cr-reinvia" hidden data-aiuto="Il rapporto è già definitivo ma la mail non è partita: la rimanda con lo stesso numero.">📤 Invia di nuovo</button>
    </div>
  </div>`;
    document.body.appendChild(box);

    $('cr-chiudi').addEventListener('click', chiudi);
    $('cr-riapri').addEventListener('click', (e) => riapri(e.currentTarget));
    $('cr-foto-add').addEventListener('click', () => $('cr-file-foto').click());
    $('cr-doc-add').addEventListener('click', () => $('cr-file-doc').click());
    $('cr-file-foto').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; carica('foto', f); });
    $('cr-file-doc').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; carica('documento', f); });
    $('cr-salva').addEventListener('click', (e) => salvaBozza(e.currentTarget).catch(() => {}));
    $('cr-pdf').addEventListener('click', () => anteprima().catch((e) => toast('Anteprima non riuscita: ' + e.message, 'err')));
    $('cr-invia').addEventListener('click', (e) => definitivo(e.currentTarget));
    $('cr-reinvia').addEventListener('click', (e) => invia(e.currentTarget));
    $('cr-dalle').addEventListener('input', mostraDurata);
    $('cr-alle').addEventListener('input', mostraDurata);
    $('cr-pers-add').addEventListener('click', () => { leggiPersone(); persone.push(personaVuota()); disegnaPersone(); });
    $('cr-norma-add').addEventListener('click', () => { leggiNorme(); norme.push({ rif: '', vigente: false }); disegnaNorme(); });
    let t = null;
    $('cr-cerca').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => cerca(e.target.value), 300); });
  }

  const personaVuota = () => ({ persona_id: null, nome: '', cognome: '', ruolo: '', ruolo_altro: '', organizzazione: inc?.impresa || '', impresa_id: inc?.impresa_id || null, email: '', riceve: false });

  /* ── apertura ── */
  async function apri(incaricoId) {
    finestra();
    const { data: i, error } = await sb.from('incarichi').select('*').eq('id', incaricoId).maybeSingle();
    if (error) { toast("Non sono riuscito a leggere l'incarico: " + error.message, 'err'); return; }
    if (!i) { toast('Incarico non trovato', 'err'); return; }
    inc = i;
    tipo = tipoDa(i);
    if (!tipo) {   // lo storico può avere in Access un tipo vuoto o doppio: vale quello del rapporto
      const { data: rx, error: eX } = await sb.from('consulenze_rapporti').select('tipo').eq('incarico_id', incaricoId).maybeSingle();
      if (eX) { toast('Non sono riuscito a leggere il rapporto: ' + eX.message, 'err'); return; }
      tipo = rx?.tipo || null;
    }
    if (!tipo) { toast('Questo incarico non è una consulenza', 'warn'); return; }

    const [rV, rR, rT, rD] = await Promise.all([
      sb.from('consulenze_voci').select('gruppo,codice,descrizione,ordine').eq('attivo', true).order('ordine'),
      sb.from('consulenze_rapporti').select('*').eq('incarico_id', incaricoId).maybeSingle(),
      sb.from('tecnici').select('tecnico_id,tecnico_nome,tecnico_cognome,titolo,firma_url,email').ilike('email', String(i.tecnico_email || '').trim()).maybeSingle(),
      sb.rpc('consulenza_dati_richiesta', { p_incarico: incaricoId }),
    ]);
    /* una lettura fallita non è un «non c'è»: aprire vuoto farebbe nascere un secondo rapporto */
    const err = rV.error || rR.error || rT.error;
    if (err) { toast('Non sono riuscito a leggere i dati della consulenza (' + err.message + '): riprova tra poco.', 'err'); return; }
    let tecRiga = rT.data;
    if (!tecRiga && rR.data?.tecnico_id) {   // incarichi vecchi senza e-mail del tecnico: vale il tecnico del rapporto
      const { data: tx, error: eT } = await sb.from('tecnici').select('tecnico_id,tecnico_nome,tecnico_cognome,titolo,firma_url,email').eq('tecnico_id', rR.data.tecnico_id).maybeSingle();
      if (eT) { toast('Non sono riuscito a leggere il tecnico: ' + eT.message, 'err'); return; }
      tecRiga = tx;
    }
    if (!tecRiga) { toast('Il tecnico di questo incarico non ha una scheda nel gestionale', 'err'); return; }
    if (rD.error) console.warn('consulenza_dati_richiesta:', rD.error);
    voci = { argomento: [], documento: [], ruolo: [] };
    (rV.data || []).forEach((v) => voci[v.gruppo]?.push(v));
    rap = rR.data || null;
    tec = tecRiga;
    richiesta = rD.data || null;

    allegati = []; invii = [];
    if (rap) {
      const [{ data: pp, error: eP }, { data: aa, error: eA }, { data: ii, error: eI }] = await Promise.all([
        sb.from('consulenze_rapporti_persone').select('*').eq('rapporto_id', rap.id).order('ordine'),
        sb.from('consulenze_rapporti_allegati').select('*').eq('rapporto_id', rap.id).order('ordine').order('id'),
        sb.from('consulenze_rapporti_invii').select('versione,tipo,inviato_il,inviato_a,dati').eq('rapporto_id', rap.id).order('versione'),
      ]);
      const eX = eP || eA || eI;
      if (eX) { toast('Non sono riuscito a leggere il rapporto per intero (' + eX.message + '): riprova tra poco.', 'err'); return; }
      persone = (pp || []).map((p) => ({ ...p }));
      allegati = (aa || []).map((a) => ({ ...a }));
      invii = ii || [];
    } else {
      persone = [];
      const r = richiesta;
      if (r && (r.email || r.rl_cognome)) {
        persone.push({ ...personaVuota(), nome: r.rl_nome || '', cognome: r.rl_cognome || '',
          organizzazione: r.ragione_sociale || inc.impresa || '', impresa_id: r.impresa_id || inc.impresa_id || null,
          email: r.email || '', riceve: emailOk(r.email) });
      } else if (inc.referente) {
        persone.push({ ...personaVuota(), cognome: inc.referente, riceve: true });
      }
    }
    personeOrig = persone.filter((p) => p.id).map((p) => ({ ...p }));
    allegatiOrig = allegati.map((a) => ({ ...a }));
    riempi();
    $('modal-cons-rapp').classList.remove('hidden');
  }

  function chiudi() { $('modal-cons-rapp')?.classList.add('hidden'); inc = null; rap = null; }

  const luogoDaIncarico = () => {
    const t = String(inc.tipo_richiesta || '').toLowerCase();
    if (/cantiere/.test(t)) return 'cantiere';
    if (/sede cpt/.test(t)) return 'sede_formedil';
    if (/sede impresa/.test(t)) return 'sede_impresa';
    return { cantiere: 'cantiere', sede_impresa: 'sede_impresa', sede_cpt: 'sede_formedil' }[richiesta?.luogo] || '';
  };

  function riempi() {
    const r = rap || {};
    const storico = r.stato === 'storico';
    const def = r.stato === 'definitivo';
    const riap = r.stato === 'riaperto';
    const sola = def || storico;   // sola lettura: il database rifiuterebbe comunque
    $('cr-titolo').textContent = tipo === 'quesito' ? '✍️ Risposta a quesito' : '📝 Rapporto di consulenza';
    document.querySelectorAll('#modal-cons-rapp .cr-solo-inc').forEach((el) => { el.style.display = tipo === 'incontro' ? '' : 'none'; });
    document.querySelectorAll('#modal-cons-rapp .cr-solo-que').forEach((el) => { el.style.display = tipo === 'quesito' ? '' : 'none'; });
    $('cr-h-quando').textContent = tipo === 'quesito' ? 'La risposta' : 'Quando e dove';
    $('cr-l-data').textContent = tipo === 'quesito' ? 'Data della risposta' : "Data dell'incontro";
    $('cr-h-persone').textContent = tipo === 'quesito' ? 'A chi va la risposta' : 'Persone presenti';
    $('cr-aiuto-persone').textContent = tipo === 'quesito'
      ? "Il richiedente è già qui se la segreteria lo aveva scritto: controlla l'indirizzo e-mail."
      : "Chi ha la spunta «riceve» e l'indirizzo e-mail riceve il rapporto.";

    const testoRich = richiesta?.quesito || richiesta?.note_modulo || inc.testo_richiesta || '';
    $('cr-info').innerHTML = '<strong>Incarico n. ' + inc.id + '</strong> — ' + esc_(inc.tipo_richiesta || '')
      + (inc.data_richiesta ? ' del ' + dIt(inc.data_richiesta) : '')
      + (inc.impresa ? '<div><strong>' + esc_(inc.impresa) + '</strong></div>' : '')
      + (inc.ore && Number(inc.corrispettivo) > 0 ? '<div>Autorizzate ' + esc_(inc.ore) + ' h a ' + esc_(inc.corrispettivo) + ' €/h: si pagano le ore effettive, fino alle autorizzate.</div>' : '')
      + (testoRich && tipo === 'incontro' ? '<div style="margin-top:4px;white-space:pre-wrap">' + esc_(testoRich) + '</div>' : '');

    const storia = invii.length > 1 || (riap && invii.length)
      ? '<div style="margin-top:4px">' + invii.map((x) => (x.tipo === 'rettifica' ? 'Rettifica' : 'Invio') + ' versione ' + x.versione + ' il ' + dIt(x.inviato_il)
          + ' a ' + esc_((x.inviato_a || []).join(', '))).join('<br>') + '</div>' : '';
    $('cr-def').innerHTML = def
      ? '<div class="cr-def"><strong>Consulenza n. ' + esc_(r.numero + '/' + r.esercizio) + '</strong>' + ((r.versione || 1) > 1 ? ' (rettifica, versione ' + r.versione + ')' : '')
        + ', definitiva dal ' + dIt(r.definitivo_il)
        + (r.inviato_il ? ' · inviata il ' + dIt(r.inviato_il) + ' a ' + esc_((r.inviato_a || []).join(', ')) : ' · <strong style="color:#c0392b">non ancora inviata</strong>')
        + (r.pdf_drive_url ? ' · <a href="' + esc_(r.pdf_drive_url) + '" target="_blank" rel="noopener">apri il PDF archiviato</a>' : '') + storia + '</div>'
      : '';
    /* lo storico: consulenze fatte prima del rapporto del gestionale, ricostruite dai documenti.
       Non hanno numero (non l'hanno mai avuto) e non si toccano dall'app. */
    $('cr-sto').innerHTML = storico
      ? '<div class="cr-sto"><strong>🗂️ Consulenza dello storico</strong>, ricostruita dai documenti: non ha un numero di consulenza e non si modifica.'
        + (r.storico_fonte ? '<div style="margin-top:4px">' + esc_(r.storico_fonte) + '</div>' : '')
        + ((r.storico_documenti || []).length ? '<div style="margin-top:4px">Documenti nel vault:<ul>' + r.storico_documenti.map((d) => '<li>' + esc_(d) + '</li>').join('') + '</ul></div>' : '')
        + (r.durata_min && !r.ora_inizio ? '<div style="margin-top:4px">Durata: ' + oreTesto(r.durata_min) + ' (orari non documentati)</div>' : '')
        + (r.inviato_il ? '<div style="margin-top:4px">Inviata il ' + dIt(r.inviato_il) + ' a ' + esc_((r.inviato_a || []).join(', ')) + '</div>' : '')
        + '</div>'
      : '';
    $('cr-riap').innerHTML = riap
      ? '<div class="cr-riap"><strong>↩️ Consulenza n. ' + esc_(r.numero + '/' + r.esercizio) + ' riaperta dalla segreteria</strong> il ' + dIt(r.riaperto_il)
        + (r.motivo_riapertura ? ': «' + esc_(r.motivo_riapertura) + '»' : '')
        + '.<br>Correggi e premi «Definitivo e invia la rettifica»: partirà come <strong>rettifica</strong>, con lo stesso numero, ai destinatari spuntati e a chi aveva ricevuto la versione di prima.' + storia + '</div>'
      : '';
    $('cr-sez-nota-rett').hidden = !riap;
    $('cr-nota-rett').value = r.nota_rettifica || '';

    $('cr-data').value = r.data || oggi();
    $('cr-dalle').value = hm(r.ora_inizio).padStart(r.ora_inizio ? 5 : 0, '0');
    $('cr-alle').value = hm(r.ora_fine).padStart(r.ora_fine ? 5 : 0, '0');
    $('cr-minuti').value = tipo === 'quesito' && r.durata_min ? r.durata_min : '';
    $('cr-modo').value = r.modo_risposta || '';
    $('cr-luogo').value = r.luogo || luogoDaIncarico();
    $('cr-indirizzo').value = r.indirizzo ?? (inc.indirizzo || '');
    $('cr-comune').value = r.comune ?? (inc.comune || '');
    $('cr-quesito').value = r.quesito ?? (tipo === 'quesito' ? testoRich : '');
    $('cr-risposta').value = r.risposta || '';
    $('cr-doc-altro').value = r.documenti_altro || '';
    $('cr-indicazioni').value = r.indicazioni || '';
    const s = r.seguito || {};
    $('cr-seg-form').checked = !!s.formazione; $('cr-seg-form-t').value = s.formazione_testo || '';
    $('cr-seg-sop').checked = !!s.sopralluogo; $('cr-seg-sop-d').value = s.sopralluogo_data || ''; $('cr-seg-sop-t').value = s.sopralluogo_testo || '';
    $('cr-seg-inc').checked = !!s.incontro; $('cr-seg-inc-t').value = s.incontro_testo || '';
    argomenti = Array.isArray(r.argomenti) ? r.argomenti.map((a) => ({ ...a })) : [];
    documenti = Array.isArray(r.documenti) ? [...r.documenti] : [];
    norme = Array.isArray(r.norme) ? r.norme.map((n) => ({ ...n })) : [];
    $('cr-cerca').value = ''; $('cr-ris').hidden = true;
    disegnaChips(); disegnaPersone(); disegnaNorme(); disegnaAllegati(sola); mostraDurata();

    /* definitivo = solo lettura: il database lo rifiuterebbe comunque */
    document.querySelectorAll('#modal-cons-rapp input, #modal-cons-rapp select, #modal-cons-rapp textarea, #modal-cons-rapp .cr-chip, #cr-pers-add, #cr-norma-add')
      .forEach((el) => { el.disabled = sola; });
    $('cr-foto-add').hidden = sola; $('cr-doc-add').hidden = sola;
    $('cr-salva').hidden = sola;
    $('cr-invia').hidden = sola;
    $('cr-invia').textContent = riap ? '✅ Definitivo e invia la rettifica' : '✅ Definitivo e invia';
    $('cr-riapri').hidden = !(def && window.__isSegreteria);
    $('cr-reinvia').hidden = !(def && !r.inviato_il && mio(inc));
    $('cr-pdf').textContent = def ? '📄 Scarica il PDF' : 'Anteprima PDF';
    $('cr-pdf').hidden = storico;   // il documento vero è quello dello storico (la mail, la lettera): un PDF nuovo sarebbe un falso
  }

  function minutiIncontro() {
    const a = $('cr-dalle').value, b = $('cr-alle').value;
    if (!a || !b) return null;
    const [ha, ma] = a.split(':').map(Number), [hb, mb] = b.split(':').map(Number);
    const m = (hb * 60 + mb) - (ha * 60 + ma);
    return m > 0 ? m : null;
  }
  const oreTesto = (min) => {
    const h = Math.floor(min / 60), m = min % 60;
    return (h ? h + (h === 1 ? ' ora' : ' ore') : '') + (h && m ? ' e ' : '') + (m ? m + ' minuti' : '');
  };
  function mostraDurata() {
    const m = minutiIncontro();
    const el = $('cr-durata');
    if (!el) return;
    if (!$('cr-dalle').value || !$('cr-alle').value) { el.textContent = ''; return; }
    if (!m) { el.innerHTML = '<span style="color:#c0392b">«Alle» deve venire dopo «Dalle».</span>'; return; }
    const sopra = inc?.ore && Number(inc.corrispettivo) > 0 && m / 60 > Number(inc.ore);
    el.innerHTML = 'Durata: ' + oreTesto(m) + (sopra ? ' — <span style="color:#9a5a00">oltre le ' + esc_(inc.ore) + ' h autorizzate: si pagano le autorizzate, la segreteria decide sulle altre.</span>' : '');
  }

  /* ── argomenti e documenti ── */
  function disegnaChips() {
    const chip = (gruppo, v, on) => '<button type="button" class="cr-chip" data-g="' + gruppo + '" data-c="' + esc_(v.codice) + '" aria-pressed="' + on + '">' + esc_(v.descrizione) + '</button>';
    $('cr-argomenti').innerHTML = voci.argomento.map((v) => chip('argomento', v, argomenti.some((a) => a.codice === v.codice))).join('');
    $('cr-documenti').innerHTML = voci.documento.filter((v) => v.codice !== 'altro').map((v) => chip('documento', v, documenti.includes(v.codice))).join('');
    document.querySelectorAll('#modal-cons-rapp .cr-chip').forEach((b) => b.addEventListener('click', () => {
      leggiTestiArgomenti();
      const c = b.dataset.c;
      if (b.dataset.g === 'argomento') {
        const k = argomenti.findIndex((a) => a.codice === c);
        if (k >= 0) argomenti.splice(k, 1); else argomenti.push({ codice: c, testo: '' });
      } else {
        const k = documenti.indexOf(c);
        if (k >= 0) documenti.splice(k, 1); else documenti.push(c);
      }
      disegnaChips();
    }));
    const desc = (c) => voci.argomento.find((v) => v.codice === c)?.descrizione || c;
    $('cr-arg-testi').innerHTML = argomenti.map((a, k) => '<div class="cr-arg"><label for="cr-arg-' + k + '">' + esc_(desc(a.codice))
      + (a.codice === 'altro' ? ' — scrivi quale' : '') + '</label><input type="text" id="cr-arg-' + k + '" data-k="' + k + '" value="' + esc_(a.testo || '')
      + '" style="width:100%" placeholder="' + (a.codice === 'altro' ? 'argomento (obbligatorio)' : 'che cosa si è detto, in una riga') + '"></div>').join('');
  }
  function leggiTestiArgomenti() {
    document.querySelectorAll('#cr-arg-testi input[data-k]').forEach((el) => {
      const a = argomenti[+el.dataset.k]; if (a) a.testo = el.value.trim();
    });
  }

  /* ── persone ── */
  function disegnaPersone() {
    const ruoli = voci.ruolo;
    $('cr-persone').innerHTML = persone.map((p, k) => `
      <div class="cr-pers" data-k="${k}">
        <input type="text" data-f="nome" value="${esc_(p.nome)}" placeholder="Nome" aria-label="Nome">
        <input type="text" data-f="cognome" value="${esc_(p.cognome)}" placeholder="Cognome" aria-label="Cognome">
        <select data-f="ruolo" aria-label="Ruolo"><option value="">— ruolo —</option>${ruoli.map((r) => `<option value="${esc_(r.codice)}"${p.ruolo === r.codice ? ' selected' : ''}>${esc_(r.descrizione)}</option>`).join('')}${p.ruolo && !ruoli.some((r) => r.codice === p.ruolo) ? `<option value="${esc_(p.ruolo)}" selected>${esc_(p.ruolo)} (com'è scritto)</option>` : ''}</select>
        <input type="text" data-f="ruolo_altro" value="${esc_(p.ruolo_altro)}" placeholder="ruolo, se «Altro»" aria-label="Altro ruolo">
        <input type="text" data-f="organizzazione" value="${esc_(p.organizzazione)}" placeholder="Organizzazione" aria-label="Organizzazione">
        <input type="email" data-f="email" value="${esc_(p.email)}" placeholder="e-mail" aria-label="E-mail">
        <div class="cr-pers-azioni">
          <label style="font-weight:400"><input type="checkbox" data-f="riceve"${p.riceve ? ' checked' : ''}> riceve ${tipo === 'quesito' ? 'la risposta' : 'il rapporto'}</label>
          <a href="#" data-togli="${k}" style="color:#c0392b">togli</a>
        </div>
      </div>`).join('') || '<div class="cr-aiuto">Nessuna persona: aggiungila dall\'anagrafica o a mano.</div>';
    document.querySelectorAll('#cr-persone [data-togli]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); leggiPersone(); persone.splice(+a.dataset.togli, 1); disegnaPersone();
    }));
  }
  function leggiPersone() {
    document.querySelectorAll('#cr-persone .cr-pers').forEach((row) => {
      const p = persone[+row.dataset.k]; if (!p) return;
      row.querySelectorAll('[data-f]').forEach((el) => { p[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    });
  }
  async function cerca(q) {
    const box = $('cr-ris');
    q = String(q || '').trim();
    if (q.length < 3) { box.hidden = true; return; }
    const pul = q.replace(/[%_,()]/g, ' ').trim();
    const { data, error } = await sb.from('persone').select('persona_id,nome,cognome,email,qualifica')
      .ilike('cognome', pul + '%').order('cognome').limit(10);
    if (error) { box.hidden = false; box.innerHTML = '<div style="padding:7px 9px;color:#c0392b;font-size:12px">Non sono riuscito a leggere l\'anagrafica: ' + esc_(error.message) + '</div>'; return; }
    box.hidden = false;
    box.innerHTML = (data || []).map((p, k) => '<button type="button" data-k="' + k + '">' + esc_((p.cognome || '') + ' ' + (p.nome || ''))
      + (p.qualifica ? ' · ' + esc_(p.qualifica) : '') + (p.email ? ' · ' + esc_(p.email) : '') + '</button>').join('')
      || '<div style="padding:7px 9px;color:#888;font-size:12px">Nessuno con questo cognome in anagrafica: aggiungilo a mano.</div>';
    box.querySelectorAll('button[data-k]').forEach((b) => b.addEventListener('click', () => {
      const p = data[+b.dataset.k];
      leggiPersone();
      persone.push({ ...personaVuota(), persona_id: p.persona_id, nome: p.nome || '', cognome: p.cognome || '', email: p.email || '', riceve: emailOk(p.email) });
      $('cr-cerca').value = ''; box.hidden = true; disegnaPersone();
    }));
  }

  /* ── norme ── */
  function disegnaNorme() {
    $('cr-norme').innerHTML = norme.map((n, k) => '<div class="cr-norma" data-k="' + k + '"><input type="text" data-f="rif" value="' + esc_(n.rif)
      + '" placeholder="es. D.Lgs. 81/2008, art. 37" aria-label="Riferimento"><label style="font-weight:400;white-space:nowrap"><input type="checkbox" data-f="vigente"'
      + (n.vigente ? ' checked' : '') + '> vigente</label><a href="#" data-togli="' + k + '" style="color:#c0392b;font-size:12px">togli</a></div>').join('');
    document.querySelectorAll('#cr-norme [data-togli]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); leggiNorme(); norme.splice(+a.dataset.togli, 1); disegnaNorme();
    }));
  }
  function leggiNorme() {
    document.querySelectorAll('#cr-norme .cr-norma').forEach((row) => {
      const n = norme[+row.dataset.k]; if (!n) return;
      row.querySelectorAll('[data-f]').forEach((el) => { n[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    });
  }

  /* ── foto e allegati: su Drive, tramite la funzione ── */
  async function chiamaFunzione(corpo) {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SB_URL}/functions/v1/send-rapporto-consulenza`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || SB_KEY}`, apikey: SB_KEY },
      body: JSON.stringify(corpo),
    });
    let esito = null;
    try { esito = await r.json(); } catch (_e) { esito = null; }
    if (!r.ok || !esito || esito.ok !== true) throw new Error(esito?.error || `il server ha risposto ${r.status}`);
    return esito;
  }
  const leggiFile = (f) => new Promise((ok, ko) => { const rd = new FileReader(); rd.onload = () => ok(String(rd.result)); rd.onerror = () => ko(new Error('file non letto')); rd.readAsDataURL(f); });
  /* le foto si riducono qui (1600 px, JPEG): nel PDF bastano, e Drive e la mail non si riempiono */
  function riduciFoto(f) {
    return leggiFile(f).then((url) => new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => ko(new Error('non è un\'immagine leggibile'));
      img.src = url;
    }));
  }
  async function carica(tipoAll, files) {
    if (!files.length) return;
    const stato = $('cr-carica-stato');
    try {
      leggiDidascalie();
      if (!rap?.id) await salvaBozza(null, true);
      for (let k = 0; k < files.length; k++) {
        const f = files[k];
        stato.textContent = 'Carico ' + (k + 1) + ' di ' + files.length + '…';
        const url = tipoAll === 'foto' ? await riduciFoto(f) : await leggiFile(f);
        const b64 = url.split(',')[1] || '';
        if (b64.length * 3 / 4 > 8 * 1024 * 1024) { toast('«' + f.name + '» supera gli 8 MB: non caricato', 'warn'); continue; }
        const mime = tipoAll === 'foto' ? 'image/jpeg' : (f.type || 'application/octet-stream');
        const nome = tipoAll === 'foto' ? f.name.replace(/\.[^.]+$/, '') + '.jpg' : f.name;
        try {
          const es = await chiamaFunzione({ azione: 'carica', rapporto_id: rap.id, tipo: tipoAll, nome, mime, base64: b64 });
          allegati.push({ ...es.allegato });
          allegatiOrig.push({ ...es.allegato });
          if (tipoAll === 'foto') fotoB64[es.allegato.id] = url;
        } catch (e) { toast('«' + f.name + '» non caricato: ' + e.message, 'err'); }
      }
      disegnaAllegati(false);
    } catch (e) {
      toast('Caricamento non riuscito: ' + e.message, 'err');
    } finally { stato.textContent = ''; }
  }
  async function fotoUrl(a) {
    if (a._url) return a._url;
    if (fotoB64[a.id]) return fotoB64[a.id];
    const es = await chiamaFunzione({ azione: 'scarica', allegato_id: a.id });
    fotoB64[a.id] = 'data:' + (es.mime || 'image/jpeg') + ';base64,' + es.base64;
    return fotoB64[a.id];
  }
  const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB');
  function disegnaAllegati(solaLettura) {
    const foto = allegati.filter((a) => a.tipo === 'foto');
    const docs = allegati.filter((a) => a.tipo === 'documento');
    $('cr-foto').innerHTML = foto.map((a) => '<div class="cr-foto" data-id="' + a.id + '"><img class="cr-mini" alt="' + esc_(a.didascalia || 'foto') + '" data-foto="' + a.id + '">'
      + '<label for="cr-did-' + a.id + '">Didascalia nel PDF</label><input type="text" id="cr-did-' + a.id + '" data-did="' + a.id + '" value="' + esc_(a.didascalia || '') + '" maxlength="300"' + (solaLettura ? ' disabled' : '') + '>'
      + (solaLettura ? '' : '<button type="button" class="cr-togli" data-togli-all="' + a.id + '">Togli la foto</button>') + '</div>').join('');
    $('cr-doc').innerHTML = docs.map((a) => '<div class="cr-doc"><span class="cr-doc-nome">📄 <a href="#" data-apri-all="' + a.id + '">' + esc_(a.nome) + '</a> <span class="cr-aiuto" style="margin:0">' + kb(a.dimensione) + '</span></span>'
      + '<label style="font-weight:400"><input type="checkbox" data-mail="' + a.id + '"' + (a.alla_mail ? ' checked' : '') + (solaLettura ? ' disabled' : '') + '> alla mail</label>'
      + (solaLettura ? '' : '<button type="button" class="cr-togli" data-togli-all="' + a.id + '">Togli</button>') + '</div>').join('')
      || (foto.length ? '' : '<div class="cr-aiuto">' + (solaLettura ? 'Nessuna foto e nessun documento.' : 'Nessuna foto e nessun documento: aggiungili qui sotto, se servono.') + '</div>');
    document.querySelectorAll('#cr-foto img[data-foto]').forEach((img) => {
      const a = allegati.find((x) => String(x.id) === img.dataset.foto);
      if (a) fotoUrl(a).then((u) => { img.src = u; }).catch(() => { img.alt = 'foto non letta da Drive'; });
    });
    document.querySelectorAll('#modal-cons-rapp [data-togli-all]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); togliAllegato(+el.dataset.togliAll); }));
    document.querySelectorAll('#modal-cons-rapp [data-apri-all]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); apriDocumento(+el.dataset.apriAll); }));
  }
  function leggiDidascalie() {
    document.querySelectorAll('#cr-foto input[data-did]').forEach((el) => { const a = allegati.find((x) => String(x.id) === el.dataset.did); if (a) a.didascalia = el.value.trim(); });
    document.querySelectorAll('#cr-doc input[data-mail]').forEach((el) => { const a = allegati.find((x) => String(x.id) === el.dataset.mail); if (a) a.alla_mail = el.checked; });
  }
  async function togliAllegato(id) {
    const a = allegati.find((x) => x.id === id); if (!a) return;
    if (!confirm('Togli «' + (a.didascalia || a.nome) + '» dal rapporto? Il file va nel cestino di Drive, da dove si recupera per 30 giorni.')) return;
    leggiDidascalie();
    try {
      await chiamaFunzione({ azione: 'elimina', allegato_id: id });
      allegati = allegati.filter((x) => x.id !== id); allegatiOrig = allegatiOrig.filter((x) => x.id !== id);
      disegnaAllegati(false);
    } catch (e) { toast('Non tolto: ' + e.message, 'err'); }
  }
  async function apriDocumento(id) {
    const a = allegati.find((x) => x.id === id); if (!a) return;
    try {
      const es = await chiamaFunzione({ azione: 'scarica', allegato_id: id });
      const bytes = Uint8Array.from(atob(es.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: es.mime || 'application/octet-stream' }));
      const l = document.createElement('a'); l.href = url; l.download = a.nome; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { toast('Documento non letto: ' + e.message, 'err'); }
  }

  /* ── riapertura (solo segreteria) ── */
  async function riapri(btn) {
    const motivo = prompt('Perché riapri la consulenza n. ' + rap.numero + '/' + rap.esercizio + '? Che cosa va corretto?\n(Resta interno: non va nel PDF né nella mail.)');
    if (motivo == null) return;
    if (motivo.trim().length < 5) { toast('Scrivi che cosa va corretto', 'warn'); return; }
    btn.disabled = true;
    try {
      const { error } = await sb.rpc('consulenza_riapri', { p_id: rap.id, p_motivo: motivo.trim() });
      if (error) throw new Error(error.message);
      toast('Riaperta: il tecnico trova «✏️ Correggi il rapporto» negli Incarichi. Rimandata, parte come rettifica.', 'ok');
      riaperti = null;
      const id = inc.id;
      await apri(id);
      if (typeof window.loadIncarichi === 'function') window.loadIncarichi().catch(() => {});
    } catch (e) { toast('Non riaperta: ' + e.message, 'err'); } finally { btn.disabled = false; }
  }

  /* ── i dati che finiscono stampati, per sezione: la rettifica dice quali sono cambiati ── */
  function datiStampati(r, pers, alle) {
    const desc = (g, c) => voci[g]?.find((v) => v.codice === c)?.descrizione || c;
    const ruolo = (p) => (p.ruolo === 'altro' ? p.ruolo_altro : desc('ruolo', p.ruolo)) || '';
    const s = r.seguito || {};
    const d = {
      'Data e orario': [dIt(r.data), hm(r.ora_inizio), hm(r.ora_fine), r.tipo === 'quesito' ? r.modo_risposta : ''].join(' '),
      'Luogo': r.tipo === 'quesito' ? '' : [LUOGHI[r.luogo] || '', r.indirizzo || '', r.comune || ''].join(' '),
      'Persone': (pers || []).filter((p) => p.nome || p.cognome).map((p) => [p.nome, p.cognome, ruolo(p), p.organizzazione].filter(Boolean).join(' ')).join('; '),
      'Quesito': r.quesito || '', 'Risposta': r.risposta || '',
      'Argomenti': (r.argomenti || []).map((a) => desc('argomento', a.codice) + ': ' + (a.testo || '')).join('; '),
      'Norme citate': (r.norme || []).map((n) => n.rif).join('; '),
      'Documenti esaminati': [...(r.documenti || []).map((c) => desc('documento', c)), r.documenti_altro || ''].filter(Boolean).join('; '),
      'Indicazioni': r.indicazioni || '',
      'Seguito proposto': [s.formazione ? 'formazione ' + (s.formazione_testo || '') : '', s.sopralluogo ? 'sopralluogo ' + (s.sopralluogo_data || '') + ' ' + (s.sopralluogo_testo || '') : '', s.incontro ? 'incontro ' + (s.incontro_testo || '') : ''].filter(Boolean).join('; '),
      'Fotografie': (alle || []).filter((a) => a.tipo === 'foto').map((a) => a.drive_id + ' ' + (a.didascalia || '')).join('; '),
      'Documenti allegati': (alle || []).filter((a) => a.tipo === 'documento' && a.alla_mail).map((a) => a.nome).join('; '),
    };
    Object.keys(d).forEach((k) => { d[k] = String(d[k]).replace(/\s+/g, ' ').trim(); });
    return d;
  }
  function confronta(prima, ora) {
    if (!prima) return [];
    const nomi = { 'Persone': r_tipo() === 'quesito' ? 'Destinatari' : 'Persone presenti' };
    return Object.keys(ora).filter((k) => (prima[k] || '') !== (ora[k] || '')).map((k) => {
      const n = nomi[k] || k;
      if (!prima[k]) return 'Aggiunto: ' + n;
      if (!ora[k]) return 'Tolto: ' + n;
      return 'Modificato: ' + n;
    });
  }
  const r_tipo = () => tipo;
  const ultimoInvioPrima = (ver, lista) => (lista || invii).filter((x) => x.versione < ver).slice(-1)[0] || null;
  const versioneDi = (r) => (r.stato === 'riaperto' ? (r.versione || 1) + 1 : (r.versione || 1));

  /* ── lettura della maschera ── */
  function leggi() {
    leggiTestiArgomenti(); leggiPersone(); leggiNorme();
    const val = (id) => ($(id)?.value || '').trim();
    const inc_ = tipo === 'incontro';
    return {
      incarico_id: inc.id, tipo, tecnico_id: tec.tecnico_id,
      impresa_id: inc.impresa_id || richiesta?.impresa_id || null,
      impresa: inc.impresa || richiesta?.ragione_sociale || null,
      cantiere_id: inc.cantiere_id || null,
      data: val('cr-data') || null,
      ora_inizio: inc_ ? (val('cr-dalle') || null) : null,
      ora_fine: inc_ ? (val('cr-alle') || null) : null,
      durata_min: inc_ ? minutiIncontro() : (parseInt(val('cr-minuti'), 10) || null),
      luogo: inc_ ? (val('cr-luogo') || null) : null,
      modo_risposta: inc_ ? null : (val('cr-modo') || null),
      indirizzo: inc_ ? (val('cr-indirizzo') || null) : null,
      comune: inc_ ? (val('cr-comune') || null) : null,
      quesito: inc_ ? null : (val('cr-quesito') || null),
      risposta: inc_ ? null : (val('cr-risposta') || null),
      argomenti: argomenti.map((a) => ({ codice: a.codice, testo: a.testo || '' })),
      documenti: inc_ ? documenti : [],
      documenti_altro: inc_ ? (val('cr-doc-altro') || null) : null,
      indicazioni: inc_ ? (val('cr-indicazioni') || null) : null,
      norme: inc_ ? [] : norme.filter((n) => n.rif),
      ...(rap?.stato === 'riaperto' ? { nota_rettifica: val('cr-nota-rett') || null } : {}),
      seguito: {
        formazione: $('cr-seg-form').checked, formazione_testo: val('cr-seg-form-t'),
        sopralluogo: $('cr-seg-sop').checked, sopralluogo_data: val('cr-seg-sop-d') || null, sopralluogo_testo: val('cr-seg-sop-t'),
        incontro: $('cr-seg-inc').checked, incontro_testo: val('cr-seg-inc-t'),
      },
    };
  }

  /* ── salvataggio: il rapporto, poi le persone riga per riga ── */
  async function salvaBozza(btn, silenzioso) {
    const d = leggi();
    if (btn) { btn.disabled = true; }
    try {
      const chi = S.user?.email || null;
      if (rap?.id) {
        const { data, error } = await sb.from('consulenze_rapporti').update({ ...d, aggiornato_da: chi }).eq('id', rap.id).select('*').maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error('il rapporto non si può più modificare (è già definitivo?)');
        rap = data;
      } else {
        const { data, error } = await sb.from('consulenze_rapporti').insert({ ...d, creato_da: chi, aggiornato_da: chi }).select('*').maybeSingle();
        if (error) throw new Error(error.message);
        rap = data;
      }
      const campi = ['persona_id', 'nome', 'cognome', 'ruolo', 'ruolo_altro', 'organizzazione', 'impresa_id', 'email', 'riceve', 'ordine'];
      const tenute = new Set();
      for (let k = 0; k < persone.length; k++) {
        const p = persone[k];
        const riga = { persona_id: p.persona_id || null, nome: p.nome || null, cognome: p.cognome || null, ruolo: p.ruolo || null,
          ruolo_altro: p.ruolo_altro || null, organizzazione: p.organizzazione || null, impresa_id: p.impresa_id || null,
          email: p.email ? p.email.trim().toLowerCase() : null, riceve: !!p.riceve, ordine: k };
        if (!riga.nome && !riga.cognome && !riga.email) continue;
        if (p.id) {
          tenute.add(p.id);
          const o = personeOrig.find((x) => x.id === p.id);
          if (o && campi.every((c) => (o[c] ?? null) === (riga[c] ?? null))) continue;
          const { error } = await sb.from('consulenze_rapporti_persone').update(riga).eq('id', p.id);
          if (error) throw new Error('persona ' + (riga.cognome || '') + ': ' + error.message);
        } else {
          const { data, error } = await sb.from('consulenze_rapporti_persone').insert({ ...riga, rapporto_id: rap.id }).select('id').maybeSingle();
          if (error) throw new Error('persona ' + (riga.cognome || '') + ': ' + error.message);
          p.id = data?.id; if (p.id) tenute.add(p.id);
        }
      }
      for (const o of personeOrig) {
        if (tenute.has(o.id)) continue;
        const { error } = await sb.from('consulenze_rapporti_persone').delete().eq('id', o.id);
        if (error) throw new Error('persona tolta ' + (o.cognome || '') + ': ' + error.message);
      }
      personeOrig = persone.filter((p) => p.id).map((p) => ({ ...p, ordine: persone.indexOf(p) }));
      leggiDidascalie();
      for (const a of allegati) {
        const o = allegatiOrig.find((x) => x.id === a.id);
        if (o && (o.didascalia || '') === (a.didascalia || '') && !!o.alla_mail === !!a.alla_mail) continue;
        const { error } = await sb.from('consulenze_rapporti_allegati').update({ didascalia: a.didascalia || null, alla_mail: !!a.alla_mail }).eq('id', a.id);
        if (error) throw new Error('allegato «' + a.nome + '»: ' + error.message);
      }
      allegatiOrig = allegati.map((a) => ({ ...a }));
      if (!silenzioso) toast('Bozza salvata: la riprendi dalla pagina Incarichi', 'ok');
      return rap;
    } catch (e) {
      toast('Bozza non salvata: ' + e.message, 'err');
      throw e;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ── Definitivo e invia ── */
  async function definitivo(btn) {
    const d = leggi();
    const nonVig = d.norme.filter((n) => !n.vigente);
    if (nonVig.length) { toast('Controlla sulla fonte ufficiale e spunta «vigente»: ' + nonVig.map((n) => n.rif).join('; '), 'warn'); return; }
    if (d.argomenti.some((a) => a.codice === 'altro' && (a.testo || '').length < 3)) { toast('Scrivi quale argomento è «Altro»', 'warn'); return; }
    const dest = persone.filter((p) => p.riceve && emailOk(p.email));
    if (!dest.length) { toast('Spunta «riceve» su almeno una persona con l\'indirizzo e-mail', 'warn'); return; }
    if (!tec.firma_url) { toast('Manca la tua firma scansionata: caricala dal profilo, come per i verbali', 'warn'); return; }
    leggiDidascalie();
    const peso = allegati.filter((a) => a.tipo === 'documento' && a.alla_mail).reduce((s, a) => s + (a.dimensione || 0), 0);
    if (peso > 15 * 1048576) { toast('I documenti «alla mail» pesano ' + kb(peso) + ': al massimo 15 MB. Togli la spunta a qualcuno (restano nella cartella del rapporto).', 'warn'); return; }
    const elenco = dest.map((p) => '• ' + [p.nome, p.cognome].filter(Boolean).join(' ') + ' <' + p.email + '>').join('\n');
    let msg;
    if (rap?.stato === 'riaperto') {
      const ver = versioneDi(rap);
      const prec = ultimoInvioPrima(ver);
      const mod = confronta(prec?.dati, datiStampati({ ...rap, ...d }, persone, allegati));
      const altri = [...new Set(invii.flatMap((x) => x.inviato_a || []))].filter((e) => !dest.some((p) => p.email.trim().toLowerCase() === e));
      if (!mod.length && !confirm('Rispetto alla versione inviata' + (prec ? ' il ' + dIt(prec.inviato_il) : '') + ' non risulta cambiato niente di ciò che si stampa. La mando lo stesso come rettifica?')) return;
      msg = 'La consulenza n. ' + rap.numero + '/' + rap.esercizio + ' parte come RETTIFICA (versione ' + ver + '): sostituisce quella inviata' + (prec ? ' il ' + dIt(prec.inviato_il) : '') + '.\n'
        + (mod.length ? 'Cambiato: ' + mod.join('; ') + '.\n' : '')
        + '\nLa ricevono:\n' + elenco + (altri.length ? '\ne chi aveva la versione di prima: ' + altri.join(', ') : '')
        + '\ncon l\'ufficio, il Coordinatore e il tecnico in copia.\n\nProcedo?';
    } else {
      msg = (tipo === 'quesito' ? 'La risposta' : 'Il rapporto') + ' prende il numero, l\'incarico n. ' + inc.id + ' si chiude e la mail parte a:\n'
        + elenco
        + '\ncon l\'ufficio, il Coordinatore e te in copia' + (d.seguito.formazione ? ' (e l\'Ufficio corsi)' : '') + '.\n\nDopo non si modifica più (la segreteria lo può riaprire). Procedo?';
    }
    if (!confirm(msg)) return;
    btn.disabled = true; const testo = btn.textContent; btn.textContent = 'Salvo…';
    try {
      await salvaBozza(null, true);
      btn.textContent = 'Do il numero…';
      const { data: es, error } = await sb.rpc('consulenza_definitivo', { p_id: rap.id });
      if (error) throw new Error(error.message);
      const { data: r2, error: e2 } = await sb.from('consulenze_rapporti').select('*').eq('id', rap.id).maybeSingle();
      if (e2 || !r2) throw new Error('numero dato (' + (es?.etichetta || '') + ') ma non riesco a rileggere il rapporto: riaprilo dagli Incarichi e premi «Invia di nuovo»');
      rap = r2;
      riaperti = null;
      if (es?.oltre_autorizzate) toast('Durata oltre le ore autorizzate: si pagano le autorizzate, la segreteria decide sulle altre.', 'warn');
      btn.textContent = 'Archivio e invio…';
      await invia(null);
    } catch (e) {
      toast('Non riuscito: ' + e.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = testo;
    }
  }

  async function invia(btn) {
    if (btn) { btn.disabled = true; }
    let doc = null, nome = null;
    try {
      await window.libreria('pdf');
      doc = await pdfRapporto(rap, persone, tec, inc);
      nome = nomeFile(rap);
      const dati = datiStampati(rap, persone, allegati);
      const modifiche = (rap.versione || 1) > 1 ? confronta(ultimoInvioPrima(rap.versione || 1)?.dati, dati) : [];
      const b64 = doc.output('datauristring').split(',')[1];
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(`${SB_URL}/functions/v1/send-rapporto-consulenza`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || SB_KEY}`, apikey: SB_KEY },
        body: JSON.stringify({ rapporto_id: rap.id, pdf_base64: b64, nome_file: nome, dati, modifiche }),
      });
      let esito = null;
      try { esito = await r.json(); } catch (_e) { esito = null; }
      if (!r.ok || !esito || esito.ok !== true) throw new Error(esito?.error || `il server ha risposto ${r.status}`);
      toast('Consulenza n. ' + esito.numero + (esito.rettifica ? ' (rettifica)' : '') + ' inviata a ' + esito.destinatari.join(', ')
        + (esito.archiviato ? ', archiviata nel vault' : ' — ⚠️ archivio non riuscito: il PDF è stato scaricato, mandalo alla segreteria'), esito.archiviato ? 'ok' : 'warn');
      if (!esito.archiviato) doc.save(nome);
      chiudi();
      if (typeof window.loadIncarichi === 'function') window.loadIncarichi().catch(() => {});
    } catch (e) {
      /* il numero c'è già: il PDF non deve andare perso, e l'invio si può rifare */
      if (doc && nome) doc.save(nome);
      toast('La mail NON è partita (' + e.message + '). Il rapporto è definitivo: riaprilo dagli Incarichi e premi «Invia di nuovo».', 'err');
      if (typeof window.loadIncarichi === 'function') window.loadIncarichi().catch(() => {});
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function anteprima() {
    await window.libreria('pdf');
    const r = rap?.stato === 'definitivo' ? rap
      : { ...leggi(), id: rap?.id, stato: rap?.stato || 'bozza', numero: rap?.numero, esercizio: rap?.esercizio, versione: rap?.versione };
    if (rap?.stato !== 'definitivo') { leggiPersone(); leggiDidascalie(); }
    const doc = await pdfRapporto(r, persone, tec, inc);
    doc.save(nomeFile(r));
  }

  /* ── il nome del file: aaaa_mm_gg_REL_Impresa_rapporto-consulenza_n1-26-27.pdf ── */
  function nomeFile(r) {
    const impresa = String(r.impresa || inc?.impresa || 'impresa')
      .replace(/\b(s\.?\s?r\.?\s?l\.?s?|s\.?\s?p\.?\s?a\.?|s\.?\s?n\.?\s?c\.?|s\.?\s?a\.?\s?s\.?|soc(\.|ietà)?\s+coop(\.|erativa)?|s\.?\s?c\.?\s?a\.?\s?r\.?\s?l\.?)\s*$/i, '');
    const pulito = impresa.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'impresa';
    const cosa = r.tipo === 'quesito' ? 'risposta-quesito' : 'rapporto-consulenza';
    const ver = r.numero ? versioneDi(r) : 1;
    const num = r.numero ? '_n' + r.numero + '-' + r.esercizio + (ver > 1 ? '_rev' + ver : '') + (r.stato === 'riaperto' ? '_bozza' : '') : '_bozza';
    return String(r.data || oggi()).replace(/-/g, '_') + '_REL_' + pulito + '_' + cosa + num + '.pdf';
  }

  /* ── il PDF ── stessa carta del verbale, sezioni diverse; si stampano solo quelle compilate */
  async function pdfRapporto(r, pers, t, i, opz) {
    const { jsPDF } = window.jspdf;
    const alle = opz?.allegati || allegati, inv = opz?.invii || invii;   // opz: per le prove e l'anteprima fuori dalla maschera
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const PW = 210, L = 15, W = PW - 30, FONDO = 278;
    const ORANGE = [231, 80, 15], GREY = [86, 92, 102], NERO = [40, 40, 40], CHIARO = [247, 246, 243];
    const que = r.tipo === 'quesito';
    const ver = r.numero ? versioneDi(r) : 1;
    const etich = r.numero ? 'n. ' + r.numero + '/' + r.esercizio + (ver > 1 ? ' rev. ' + ver : '') : 'BOZZA';
    let y = 16;
    const font = (st, sz, col) => { doc.setFont('helvetica', st); doc.setFontSize(sz); doc.setTextColor(...(col || GREY)); };
    const salto = (h) => { if (y + h > FONDO) { doc.addPage(); y = 20; } };

    let xT = L;
    try {
      if (logoImg && logoImg.complete && logoImg.naturalWidth) {
        const h = 11, w = h * logoImg.naturalWidth / logoImg.naturalHeight;
        doc.addImage(logoImg, 'PNG', L, y - 4, w, h, undefined, 'FAST');
        xT = L + w + 6;
      }
    } catch (_e) { /* la carta regge anche senza logo */ }
    if (xT === L) { font('bold', 11, ORANGE); doc.text('FORMEDIL PADOVA', L, y); xT = L + 45; }
    font('bold', 9, ORANGE); doc.text('Area Sicurezza e Salute', xT, y);
    font('normal', 7.5, GREY); doc.text('Via Basilicata 10 — 35127 Padova', xT, y + 4);
    y += 13;
    doc.setDrawColor(...ORANGE); doc.setLineWidth(0.6); doc.line(L, y, PW - L, y);
    y += 10;

    font('bold', 15, NERO); doc.text(que ? 'Risposta a quesito' : 'Rapporto di consulenza', L, y);
    font('bold', 12, r.numero ? ORANGE : [192, 57, 43]); doc.text(etich, PW - L, y, { align: 'right' });
    y += 6;
    font('normal', 9, GREY);
    const sotto = (que ? 'Quesito' : 'Consulenza ' + (LUOGHI[r.luogo] || '').toLowerCase().replace("sede dell'impresa", "in sede dell'impresa").replace('sede di', 'nella sede di'))
      + ' — incarico n. ' + i.id + (i.data_richiesta ? ' — richiesta del ' + dIt(i.data_richiesta) : '');
    doc.text(sotto, L, y);
    y += 8;
    if (ver > 1) {
      /* la rettifica lo dice in testa, come i verbali */
      const prec = ultimoInvioPrima(ver, inv);
      const fr = 'RETTIFICA' + (r.stato === 'riaperto' ? ' (bozza)' : '') + ' — sostituisce integralmente ' + (que ? 'la risposta inviata' : 'il rapporto inviato')
        + (prec ? ' il ' + dIt(prec.inviato_il) : ' in precedenza') + ', da ritenersi privo di validità.';
      const ll = doc.splitTextToSize(fr, W - 8);
      doc.setFillColor(253, 236, 234); doc.setDrawColor(192, 57, 43); doc.setLineWidth(0.3);
      doc.rect(L, y - 1, W, ll.length * 4.6 + 4, 'FD');
      font('bold', 9, [192, 57, 43]); doc.text(ll, L + 4, y + 3.4);
      y += ll.length * 4.6 + 9;
    }

    const tecNome = [t.titolo, t.tecnico_nome, t.tecnico_cognome].filter(Boolean).join(' ');
    const richiedenti = pers.filter((p) => p.riceve).map((p) => [p.nome, p.cognome].filter(Boolean).join(' ')).filter(Boolean).join(', ');
    const righe = que ? [
      ['Impresa', r.impresa],
      ['Richiedente', richiedenti],
      ['Data della risposta', dIt(r.data) + (r.modo_risposta === 'telefono' ? ' (anticipata al telefono)' : '')],
      ['Tecnico', tecNome],
    ] : [
      ['Impresa', r.impresa],
      ['Data e orario', dIt(r.data) + (r.ora_inizio && r.ora_fine ? ', dalle ' + hm(r.ora_inizio) + ' alle ' + hm(r.ora_fine) : '') + (r.durata_min ? ' (' + oreTesto(r.durata_min) + ')' : '')],
      ['Luogo', [LUOGHI[r.luogo], [r.indirizzo, r.comune].filter(Boolean).join(', ')].filter(Boolean).join(' — ')],
      ['Tecnico', tecNome],
    ];
    const rr = righe.filter((x) => x[1]);
    const linee = rr.map(([k, v]) => [k, doc.splitTextToSize(String(v), W - 46)]);
    const hBox = linee.reduce((s, [, l]) => s + l.length * 4.6 + 1.6, 0) + 5;
    doc.setFillColor(...CHIARO); doc.rect(L, y, W, hBox, 'F');
    let yy = y + 5.5;
    for (const [k, l] of linee) {
      font('normal', 8, GREY); doc.text(k, L + 4, yy);
      font('bold', 9.5, NERO); doc.text(l, L + 42, yy);
      yy += l.length * 4.6 + 1.6;
    }
    y += hBox + 8;

    const titolo = (s) => {
      salto(16);
      doc.setFillColor(...ORANGE); doc.rect(L, y - 3.6, 2.4, 5, 'F');
      font('bold', 9.5, NERO); doc.text(String(s).toUpperCase(), L + 5.5, y);
      y += 6;
    };
    const paragrafo = (testo, rientro) => {
      font('normal', 9.5, NERO);
      for (const riga of doc.splitTextToSize(String(testo), W - (rientro || 0))) { salto(6); doc.text(riga, L + (rientro || 0), y); y += 4.8; }
      y += 3;
    };

    if (!que) {
      const pp = pers.filter((p) => p.nome || p.cognome);
      if (pp.length) {
        titolo('Persone presenti');
        const ruolo = (p) => (p.ruolo === 'altro' ? p.ruolo_altro : (voci.ruolo.find((v) => v.codice === p.ruolo)?.descrizione || p.ruolo)) || '';
        font('normal', 7.5, GREY);
        doc.text('Nome', L, y); doc.text('Ruolo', L + 62, y); doc.text('Organizzazione', L + 112, y);
        y += 1.5; doc.setDrawColor(220, 220, 220); doc.setLineWidth(0.2); doc.line(L, y, PW - L, y); y += 4.2;
        for (const p of pp) {
          salto(7);
          font('normal', 9.5, NERO);
          doc.text(doc.splitTextToSize([p.nome, p.cognome].filter(Boolean).join(' '), 58)[0], L, y);
          doc.text(doc.splitTextToSize(ruolo(p), 48)[0], L + 62, y);
          doc.text(doc.splitTextToSize(p.organizzazione || '', W - 112)[0], L + 112, y);
          y += 5.2;
        }
        y += 4;
      }
    }

    if (que && r.quesito) { titolo('Quesito'); paragrafo(r.quesito); }
    if (que && r.risposta) { titolo('Risposta'); paragrafo(r.risposta); }

    const args = (r.argomenti || []);
    if (args.length) {
      titolo(que ? 'Argomenti' : 'Argomenti trattati');
      args.forEach((a, k) => {
        const d = a.codice === 'altro' ? (a.testo || 'Altro') : (voci.argomento.find((v) => v.codice === a.codice)?.descrizione || a.codice);
        salto(10);
        font('bold', 9.5, ORANGE); doc.text(String(k + 1), L + 1, y);
        font('bold', 9.5, NERO); doc.text(doc.splitTextToSize(d, W - 8), L + 7, y);
        y += 4.8;
        if (a.testo && a.codice !== 'altro') paragrafo(a.testo, 7); else y += 1.5;
      });
      y += 2;
    }

    if (que && (r.norme || []).length) {
      titolo('Norme citate');
      paragrafo(r.norme.map((n) => '• ' + n.rif).join('\n'));
    }

    if (!que) {
      const docs = (r.documenti || []).map((c) => voci.documento.find((v) => v.codice === c)?.descrizione || c);
      if (r.documenti_altro) docs.push(r.documenti_altro);
      if (docs.length) { titolo('Documenti esaminati'); paragrafo(docs.join('; ') + '.'); }
      if (r.indicazioni) { titolo('Indicazioni'); paragrafo(r.indicazioni); }
    }

    const s = r.seguito || {};
    const seg = [];
    if (s.formazione) seg.push('Formazione' + (s.formazione_testo ? ': ' + s.formazione_testo : '') + " (l'Ufficio corsi è informato).");
    if (s.sopralluogo) seg.push('Sopralluogo congiunto in cantiere proposto' + (s.sopralluogo_data ? ' per il ' + dIt(s.sopralluogo_data) : '') + (s.sopralluogo_testo ? ': ' + s.sopralluogo_testo : '') + '.');
    if (s.incontro) seg.push('Nuovo incontro' + (s.incontro_testo ? ': ' + s.incontro_testo : '') + '.');
    if (seg.length) { titolo('Seguito proposto'); paragrafo(seg.join('\n')); }

    const foto = (alle || []).filter((a) => a.tipo === 'foto');
    if (foto.length) {
      salto(80);   // il titolo non resta solo in fondo alla pagina
      titolo('Fotografie');
      const lw = (W - 6) / 2;
      let col = 0, hRiga = 0;
      for (const a of foto) {
        let url = null;
        try { url = await fotoUrl(a); } catch (_e) { url = null; }   // se Drive non risponde, al posto della foto un riquadro che lo dice
        let w = lw, h = 60;
        if (url) {
          const dim = await new Promise((ok) => { const im = new Image(); im.onload = () => ok([im.naturalWidth, im.naturalHeight]); im.onerror = () => ok(null); im.src = url; });
          if (dim) { h = Math.min(65, lw * dim[1] / dim[0]); w = h * dim[0] / dim[1]; }
        }
        const did = a.didascalia ? doc.splitTextToSize(a.didascalia, lw) : [];
        const hTot = h + did.length * 4 + 5;
        if (col === 0) salto(hTot);
        const x = L + col * (lw + 6);
        if (url) doc.addImage(url, 'JPEG', x + (lw - w) / 2, y, w, h, undefined, 'FAST');
        else { doc.setDrawColor(200, 200, 200); doc.rect(x, y, lw, h); font('italic', 8, GREY); doc.text('foto non letta', x + lw / 2, y + h / 2, { align: 'center' }); }
        if (did.length) { font('normal', 8, GREY); doc.text(did, x, y + h + 4); }
        hRiga = Math.max(hRiga, hTot);
        col++;
        if (col === 2) { col = 0; y += hRiga + 3; hRiga = 0; }
      }
      if (col) y += hRiga + 3;
      y += 2;
    }
    const docAll = (alle || []).filter((a) => a.tipo === 'documento' && a.alla_mail);
    if (docAll.length) { titolo('Documenti allegati alla mail'); paragrafo(docAll.map((a) => '• ' + a.nome).join('\n')); }

    salto(40);
    y += 2;
    font('italic', 8.5, GREY);
    paragrafo(que
      ? 'La risposta si basa su quanto descritto nel quesito. Le scelte e gli adempimenti restano in capo ai soggetti che la norma obbliga.'
      : "Il rapporto riassume l'incontro e le indicazioni date. Le scelte e gli adempimenti restano in capo ai soggetti che la norma obbliga.");
    y += 4;
    font('normal', 9.5, NERO); doc.text('Padova, ' + dIt(r.data), L, y + 10);
    const xF = PW - L - 60;
    try {
      if (t.firma_url && typeof window.getFirmaSignedUrl === 'function') {
        const url = await window.getFirmaSignedUrl(t.firma_url);
        const b64 = url ? await window.fetchImageBase64(url) : null;
        if (b64) doc.addImage(b64, b64.startsWith('/9j') ? 'JPEG' : 'PNG', xF + 5, y - 2, 50, 16, undefined, 'FAST');
      }
    } catch (_e) { /* senza firma la carta resta; il definitivo la pretende già */ }
    font('normal', 8, GREY); doc.text('Il tecnico', xF + 30, y + 17, { align: 'center' });
    font('bold', 9.5, NERO); doc.text(tecNome, xF + 30, y + 21.5, { align: 'center' });

    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      doc.setDrawColor(225, 225, 225); doc.setLineWidth(0.2); doc.line(L, 286, PW - L, 286);
      font('normal', 7, GREY);
      doc.text('FORMEDIL PADOVA — Area Sicurezza e Salute — cpt@formedilpadova.it', L, 290);
      doc.text('Consulenza ' + etich + ' — pag. ' + p + ' di ' + n, PW - L, 290, { align: 'right' });
    }
    return doc;
  }

  document.addEventListener('DOMContentLoaded', () => {
    logoImg = new Image();
    logoImg.onerror = () => { logoImg = null; };
    logoImg.src = 'logo_formedil.png';
  });

  window.ConsRapp = { apri, pulsante, tipo: tipoIncarico, mio, nomeFile, pdf: pdfRapporto, datiStampati, confronta };
})();
