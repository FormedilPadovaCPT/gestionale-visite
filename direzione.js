/* ============================================================
   DIREZIONE E CONSIGLIO — la pagina del Direttore e il registro delle
   questioni in attesa di decisione (25/09/2026, deciso dall'utente)

   Un ingresso solo per il Direttore, nel gestionale (stessa scelta fatta
   per il coordinatore il 17/09: chi non è segreteria lavora da qui).
   La pagina «🏛️ Direzione» ha tre riquadri:
     · le AUTORIZZAZIONI dei servizi CPT in attesa del suo visto (le
       riempie loadAutorizzazioni di index.html; il collegamento apre la
       maschera dell'app Segreteria già collegata, perché le due app
       stanno sulla stessa origine e condividono l'accesso);
     · le PROPOSTE richieste sui cantieri critici: qui il Direttore legge
       il caso, i verbali e la cronologia, e propone di segnalare o di non
       segnalare (funzione s_critico_conferma_direttore, che accetta solo
       lui e porta il caso al Presidente). Decide il Presidente, legale
       rappresentante (regola del 05/10/2026: Direttore e Commissione
       Sicurezza propongono); fino al 16/11/2026 qui il Direttore
       «confermava»;
     · il REGISTRO delle questioni in attesa: le righe automatiche (ciò che
       il database sa già: autorizzazioni e conferme) e quelle scritte a
       mano da coordinatore e segreteria. Si ordina per giorni di attesa.
       Il Direttore risponde qui (s_decisione_rispondi) con tre esiti:
       decide, rinvia a una data (il promemoria tace fino a quel giorno),
       oppure PROPONE UN INCONTRO a coordinatore e segreteria — data
       facoltativa, loro ricevono un avviso e chiudono con «Incontro
       fatto» (25/09/2026, stesso giorno della prima versione). La
       PRIORITÀ (normale | alta) la impostano ufficio e coordinatore,
       mai chi decide — stessa scelta a due valori dei cantieri critici.
   La Presidenza (presidente e vicepresidente) vede lo stesso registro per
   le sole questioni che spettano a lei. Coordinatore e segreteria hanno
   il registro nella Zona Coordinatore: aprono, ritirano, prendono in
   carico le decisioni.

   Nella Zona Segreteria c'è l'obiettivo di visite dell'esercizio (regola
   CEIV: 100 visite ogni 50.000 euro di contributi), che le Statistiche
   mostrano a tutti, Consiglio compreso.

   Script classico come cantieri-critici-coord.js: usa window.sb, window.S
   e window.toast del modulo principale. Tabelle s_decisioni,
   s_decisioni_eventi, visite_obiettivo_esercizio (SQL in
   segreteria-app/supabase/sql/2026_09_25_direzione_decisioni.sql).
   ============================================================ */

(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dIt = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
  const oraIt = (ts) => (ts ? new Date(ts).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  const giorni = (d) => (d ? Math.max(0, Math.floor((new Date(oggi()) - new Date(String(d).slice(0, 10))) / 864e5)) : null);
  const avviso = (msg, tipo) => (window.toast ? window.toast(msg, tipo) : alert(msg));
  const S = () => window.S || {};
  const SEGRETERIA_URL = 'https://formedilpadovacpt.github.io/segreteria/';

  /* (15/10/2026) segreteria e coordinatore decidono le questioni che apre il Direttore */
  const DECISORI = { direttore: 'Direttore', presidenza: 'Presidenza', commissione: 'Commissione Sicurezza', segreteria: 'Segreteria', coordinatore: 'Coordinatore' };
  const EVENTI = { apertura: 'Aperta', modifica: 'Modificata', decisione: 'Decisione', rinvio: 'Rinvio', incontro_proposto: 'Incontro proposto', presa_in_carico: 'Presa in carico', seguito: 'Seguito (task nel second brain)', ritiro: 'Ritirata', riapertura: 'Riaperta', proposta: 'Proposta dal second brain', pubblicazione: 'Resa visibile' };
  const EV_CRIT = { apertura: 'Apertura', nota: 'Nota', lettera_impresa: "Comunicazione all'impresa", sollecito: 'Sollecito', pec_richiesta: 'PEC chiesta all\'Amministrazione',
    contatto_impresa: "L'impresa ha ricontattato", visita_riprogrammata: 'Visita riprogrammata', visita_successiva: 'Verbale successivo', decisione: 'Decisione',
    risposta_tecnico: 'Risposta al tecnico', conferenza_proposta: 'Proposta di conferenza', demandata: 'Passata per proposta o decisione', decisione_organo: 'Decisione del Presidente',
    autorizzazione_direttore: 'Proposta del Direttore', segnalazione_organi: 'Segnalazione a SPISAL / ITL', riscontro_organo: "Riscontro dell'organo di vigilanza" };

  /* ── chi sono: lo dice il database, non un elenco di indirizzi ── */
  let _ruoli = null;
  const _aperteQ = new Set();   // le questioni aperte col tocco (26/09/2026): restano aperte quando l'elenco si ridisegna
  /* 26/09/2026, proposta A scelta dall'utente («tabella»): sul PC il registro è una
     tabella con le colonne; si ordina cliccando le intestazioni e si filtra coi
     contatori. Sul telefono resta l'elenco che si apre. (Lo stesso giorno si è
     provato elenco + dettaglio, B; l'utente è tornato alla tabella, come per gli
     incarichi.) */
  let _ordQ = 'prio';            // prio (alta prima, poi attesa) | n | t | e | g
  let _filtroQ = 'tutte';        // tutte | alta | scadute
  let _archAperto = false;       // (14/10/2026) il riquadro delle decisioni prese resta aperto quando l'elenco si ridisegna
  async function ruoli() {
    /* la memoria vale per UN utente: se sullo stesso telefono entra un altro
       account (26/09/2026: il Direttore vedeva «Ritira» e la priorità della
       segreteria, e non «Rispondi») si rilegge */
    const email = (window.S && window.S.user && window.S.user.email) || '';
    if (_ruoli && _ruoli.email === email) return _ruoli;
    /* (21/10/2026) due riquadri che chiedono i ruoli insieme aspettano la STESSA lettura: prima partivano
       due volte le cinque is_*, e il 21/10 erano dentro la raffica che ha messo in coda il database */
    if (_ruoliInCorso && _ruoliInCorso.email === email) return _ruoliInCorso.p;
    const sb = window.sb;
    const chiedi = async (f) => { try { const { data, error } = await sb.rpc(f); return !error && data === true; } catch (_e) { return false; } };
    const p = (async () => {
      // presidente (04/10/2026): solo lui firma i documenti nell'app, non il Vicepresidente
      // commissione (10/12/2026): un consigliere della Commissione Sicurezza, che dà il suo parere sui casi passati alla Commissione
      const [direttore, presidenza, coord, segr, presidente, commissione] = await Promise.all(['is_direttore', 'is_presidenza', 'is_coordinatore', 'is_segreteria', 'is_presidente', 'is_commissione'].map(chiedi));
      const r = { email, direttore, presidenza, coord, segr, presidente, commissione };
      if (_ruoliInCorso && _ruoliInCorso.p === p) _ruoli = r;   // un'uscita nel frattempo non lascia ruoli vecchi in memoria
      return r;
    })();
    _ruoliInCorso = { email, p };
    try { return await p; } finally { if (_ruoliInCorso && _ruoliInCorso.p === p) _ruoliInCorso = null; }
  }
  let _ruoliInCorso = null;
  window.addEventListener('gestionale-logout', () => { _ruoli = null; _ruoliInCorso = null; });

  /* ── piccola finestra sovrapposta (per il caso critico e la cronologia) ── */
  function finestra(titolo, html) {
    chiudi();
    const f = document.createElement('div');
    f.id = 'dir-finestra';
    f.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9500;display:flex;align-items:center;justify-content:center;padding:16px';
    f.innerHTML = `<div style="background:#fff;border-radius:10px;max-width:760px;width:100%;max-height:92vh;overflow:auto;border-top:5px solid #e7500f;box-shadow:0 8px 30px rgba(0,0,0,.25);font-size:14px;color:#222">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px 6px;gap:10px">
        <strong style="font-size:16px;color:#565c66">${titolo}</strong>
        <button type="button" data-chiudi style="background:none;border:0;font-size:20px;cursor:pointer;color:#888">✕</button></div>
      <div style="padding:6px 18px 16px">${html}</div></div>`;
    f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-chiudi]')) chiudi(); });
    document.body.appendChild(f);
    return f;
  }
  function chiudi() { const f = $('dir-finestra'); if (f) f.remove(); }

  /* PERCHÉ esce dal registro (26/09/2026). Il second brain legge ritiro_tipo per
     sapere che cosa fare della task: «risolta» la chiude, «non da mostrare» e
     «doppione» la lasciano aperta. Prima c'era solo un motivo libero, e «già
     risolto» e «non opportuna» finivano nello stesso campo. */
  function chiediRitiro(titolo, predefinito) {
    return new Promise((fine) => {
      let esito = null;
      const opz = [
        ['risolta', 'Già risolta o già decisa', 'la task nel second brain si chiude'],
        ['non_mostrare', 'Non è materia per il Direttore', 'la task resta aperta, solo non la vede lui'],
        ['doppione', 'Doppione di un\'altra questione', 'la task resta legata all\'altra'],
      ];
      const f = finestra(titolo, `<div style="font-size:13px;color:#555;margin-bottom:8px">Perché esce dal registro? Serve al second brain per sapere che cosa fare della task.</div>
        ${opz.map(([v, t, s]) => `<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;text-transform:none;letter-spacing:0;font-size:13.5px;font-weight:600;color:#333;cursor:pointer"><input type="radio" name="dir-rit" value="${v}"${v === predefinito ? ' checked' : ''} style="width:18px;height:18px;margin:1px 0 0;accent-color:#e7500f"><span>${t}<br><span style="font-weight:400;color:#777;font-size:12px">${s}</span></span></label>`).join('')}
        <textarea id="dir-rit-motivo" rows="2" placeholder="Due parole su come è andata (facoltativo)" style="width:100%;margin-top:6px;font-size:13px"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button type="button" class="btn-outline btn-sm" data-chiudi>Annulla</button><button type="button" class="btn-primary btn-sm" id="dir-rit-ok">Togli dal registro</button></div>`);
      const oss = new MutationObserver(() => { if (!document.body.contains(f)) { oss.disconnect(); fine(esito); } });
      oss.observe(document.body, { childList: true });
      f.querySelector('#dir-rit-ok').addEventListener('click', () => {
        const scelto = f.querySelector('input[name="dir-rit"]:checked');
        if (!scelto) { avviso('Scegli perché esce dal registro.', 'err'); return; }
        const motivo = f.querySelector('#dir-rit-motivo').value.trim();
        const etichetta = opz.find((o) => o[0] === scelto.value)[1].toLowerCase();
        esito = { ritiro_tipo: scelto.value, ritirata_motivo: motivo || etichetta };
        chiudi();
      });
    });
  }

  function con(btn, fn) {
    return (async () => {
      const t = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Un attimo…'; }
      try { await fn(); } catch (e) { avviso('Non riuscito: ' + (e.message || e), 'err'); }
      finally { if (btn) { btn.disabled = false; btn.textContent = t; } }
    })();
  }

  /* ════════════════════════════════════════════════════════════
     1. CANTIERI CRITICI — le proposte del Direttore, la decisione del Presidente
     ════════════════════════════════════════════════════════════ */
  /* ── ANTEPRIMA «VEDI COME…» (veste v2, 03/10/2026) ──
     La segreteria che guarda la pagina «come Presidenza» o «come Direttore» deve vedere ciò che vedrebbe
     quel ruolo. Nell'app vera lo fa già il database: alla Presidenza dà le sole questioni indirizzate a
     lei e i cantieri critici che le sono stati demandati. Nell'anteprima i permessi restano quelli della
     segreteria, quindi il filtro va rifatto qui. «come» è null per chiunque non stia GUARDANDO la pagina di un altro
     (vesteV2.simula): il Direttore e la Presidenza veri hanno la loro pagina intera, coi pulsanti per rispondere:
     in quel caso non cambia niente. */
  function come() {
    try { const v = window.vesteV2; if (!v || !v.simula || !v.simula()) return null; const r = v.ruolo(); return r === 'presidenza' || r === 'direttore' ? r : null; } catch (_e) { return null; }
  }
  /* pura: i casi demandati a «chi» e non ancora decisi da lui — la stessa regola di s_direzione_in_attesa */
  function criticiDemandati(casi, eventi, chi) {
    const chiude = chi === 'presidenza' ? 'decisione_organo' : 'autorizzazione_direttore';
    const out = [];
    (casi || []).forEach((c) => {
      if (c.stato === 'chiuso' || c.stato === 'annullato') return;
      const suoi = (eventi || []).filter((e) => e.critico_id === c.id);
      const chiesta = suoi.filter((e) => e.tipo === 'demandata' && e.dati && e.dati.chi === chi).map((e) => String(e.created_at)).sort().pop();
      if (!chiesta) return;
      if (suoi.some((e) => e.tipo === chiude && String(e.created_at) > chiesta)) return;
      out.push({ id: c.id, impresa: c.impresa_nome, cantiere: c.cantiere_desc, data_evento: c.data_evento, dal: chiesta.slice(0, 10) });
    });
    return out.sort((a, b) => String(a.dal).localeCompare(String(b.dal)));
  }
  async function criticiCome(chi) {
    const sb = window.sb;
    const { data: casi, error } = await sb.from('s_cantieri_critici').select('id,impresa_nome,cantiere_desc,data_evento,stato').not('stato', 'in', '(chiuso,annullato)');
    if (error) throw new Error(error.message);
    if (!casi || !casi.length) return [];
    const { data: eventi, error: e2 } = await sb.from('s_cantieri_critici_eventi').select('critico_id,tipo,dati,created_at')
      .in('critico_id', casi.map((c) => c.id)).in('tipo', ['demandata', 'decisione_organo', 'autorizzazione_direttore']);
    if (e2) throw new Error(e2.message);
    return criticiDemandati(casi, eventi, chi);
  }

  async function inAttesa() {
    const { data, error } = await window.sb.rpc('s_direzione_in_attesa');
    if (error) throw new Error(error.message);
    return data || { autorizzazioni: [], critici: [] };
  }

  function boxCritici(host, critici, errore, pres) {
    if (!host) return;
    /* (16/11/2026) il Direttore propone, il Presidente decide */
    const una = pres ? 'decisione richiesta' : 'proposta richiesta', tante = pres ? 'decisioni richieste' : 'proposte richieste';
    if (errore) {
      host.innerHTML = `<div class="card" style="border-left:4px solid #c0392b"><h3>⚠️ Cantieri critici — ${tante}</h3><p style="font-size:13px;color:#c0392b;margin:0">Non sono riuscito a leggere i casi che aspettano te: ${esc(errore)}</p></div>`;
      return;
    }
    if (!critici.length) {
      host.innerHTML = `<div class="card" style="border-left:4px solid #95C22F"><h3>⚠️ Cantieri critici — ${tante}</h3><p style="font-size:13px;color:#555;margin:0">Nessun caso in attesa.</p></div>`;
      return;
    }
    host.innerHTML = `<div class="card" style="border-left:4px solid #8e44ad"><h3>⚠️ Cantieri critici — <span style="color:#8e44ad">${critici.length} ${critici.length === 1 ? una : tante}</span></h3>
      <p style="font-size:12.5px;color:#555;margin:0 0 6px">${pres ? 'Casi su cui decidere se segnalare agli organi di vigilanza: la decisione è tua, Direttore e Commissione Sicurezza propongono.' : 'Casi su cui ti è chiesta una proposta: se segnalare agli organi di vigilanza lo decide il Presidente.'} Tocca la riga: vedi caso, verbali e cronologia, e rispondi.</p>
      ${critici.map((c) => { const g = giorni(c.dal); return `<div data-crit="${c.id}" data-aiuto="Apre il caso con i verbali del cantiere e la cronologia: da lì rispondi. La risposta resta in cronologia col tuo nome, data e ora." style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 0;border-top:1px solid #f0e6dd;cursor:pointer">
        <strong style="font-size:12px">n° ${c.id}</strong>
        <span style="font-size:13px;flex:1;min-width:220px"><strong>${esc(c.impresa || '—')}</strong> — ${esc(c.cantiere || '')}</span>
        <span style="font-size:11.5px;color:#888">evento del ${dIt(c.data_evento)}</span>
        <span style="background:#f3e8f8;color:#8e44ad;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:600">${g == null ? 'in attesa' : 'in attesa da ' + g + ' g'}</span>
        <button class="btn-primary btn-sm" type="button">Apri</button></div>`; }).join('')}</div>`;
    host.querySelectorAll('[data-crit]').forEach((r) => r.addEventListener('click', () => apriCritico(Number(r.dataset.crit))));
  }

  /* (10/12/2026) i pareri non sono decisioni: si dice di chi sono */
  function etichettaEvento(e) {
    const dd = e.dati || {};
    if (e.tipo === 'decisione_organo' && dd.valore === 'parere') return 'Parere del Vicepresidente';
    if (e.tipo === 'decisione' && dd.valore === 'parere' && dd.chi === 'Commissione') return 'Parere di un componente della Commissione Sicurezza';
    if (e.tipo === 'decisione' && dd.valore === 'proposta') return 'Proposta';
    if (e.tipo === 'decisione' && dd.valore === 'parere') return 'Parere';
    return EV_CRIT[e.tipo] || e.tipo;
  }

  async function apriCritico(id) {
    const sb = window.sb;
    const R = await ruoli();
    const [{ data: d, error }, { data: eventi }] = await Promise.all([
      sb.from('s_cantieri_critici').select('*').eq('id', id).maybeSingle(),
      sb.from('s_cantieri_critici_eventi').select('*').eq('critico_id', id).order('created_at'),
    ]);
    if (error || !d) { avviso('Caso non trovato' + (error ? ': ' + error.message : '.'), 'err'); return; }
    let verbali = [];
    if (d.cantiere_id) {
      const r = await sb.from('visite').select('nr_verbale,data_visita,ipc,segnalazione,elimina').eq('cantiere_id', d.cantiere_id).order('data_visita');
      verbali = (r.data || []).filter((v) => !v.elimina);
    }
    const fermo = ['chiuso', 'annullato'].includes(d.stato);
    /* 25/09/2026, rivisto il 16/11/2026: il Direttore PROPONE (autorizzazione_direttore), il
       Presidente DECIDE (decisione_organo, scritto dalla funzione della Presidenza). Prima: la conferma vera è del Direttore (autorizzazione_direttore) o della
       Presidenza (decisione_organo, con «chi» = Presidente/Vicepresidente); chi non è
       né l'uno né l'altra (coordinatore/segreteria, quando apre il caso dalla lista
       automatica delle questioni) vede solo la cronologia: risponde da dove gestisce
       davvero il caso — Zona Coordinatore o l'app segreteria. */
    const perDirettore = R.direttore, perPresidenza = R.presidenza && !R.direttore;
    /* (10/12/2026) il consigliere della Commissione vede solo i casi passati alla Commissione (lo dice il database) e dà un parere */
    const perCommissione = R.commissione && !R.direttore && !R.presidenza;
    const miaCarica = S().carica === 'presidente' ? 'Presidente' : S().carica === 'vicepresidente' ? 'Vicepresidente' : null;
    /* (16/11/2026) Presidente e Vicepresidente ne parlano insieme, la parola è solo del Presidente: il Vicepresidente scrive un parere */
    const sonoVice = perPresidenza && miaCarica === 'Vicepresidente';
    const gia = perDirettore
      ? [...(eventi || [])].reverse().find((e) => e.tipo === 'autorizzazione_direttore')
      : perCommissione
        ? [...(eventi || [])].reverse().find((e) => e.tipo === 'decisione' && e.dati && e.dati.chi === 'Commissione' && e.dati.utente === String(R.email || '').toLowerCase())
      : perPresidenza
        ? [...(eventi || [])].reverse().find((e) => e.tipo === 'decisione_organo' && (!miaCarica || !e.dati || !e.dati.chi || e.dati.chi === miaCarica))
        : null;
    const riga = (k, v) => `<div style="padding:4px 0;border-bottom:1px solid #f2f2f2;font-size:13px"><strong>${k}:</strong> ${v}</div>`;
    const azioni = fermo ? `<p style="font-size:13px;color:#555">Il caso è ${esc(d.stato)}: non c'è niente da proporre né da decidere.</p>`
      : perDirettore ? `
        ${gia ? `<p style="font-size:12.5px;color:#555">Hai già risposto: ${esc(gia.testo || '')} Puoi rispondere di nuovo: vale l'ultima.</p>` : ''}
        <p style="font-size:12.5px;color:#555">Se segnalare lo decide il Presidente: qui fai la tua proposta. Resta in cronologia col tuo nome, data e ora, e porta il caso al Presidente, che riceve un avviso nell'app. La segnalazione la prepara poi la segreteria, dopo la sua decisione.</p>
        <label style="font-size:12px">Una nota (facoltativa)</label><textarea id="dir-cd-nota" rows="3" style="width:100%;box-sizing:border-box"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px">
          <button type="button" class="btn-outline btn-sm" id="dir-cd-no" data-aiuto="Registra in cronologia che proponi di NON segnalare agli organi di vigilanza, e porta il caso al Presidente, che decide.">⛔ Propongo di non segnalare</button>
          <button type="button" class="btn-primary btn-sm" id="dir-cd-si" data-aiuto="Registra in cronologia che proponi di SEGNALARE a SPISAL / ITL, e porta il caso al Presidente, che decide.">✅ Propongo di segnalare</button>
          <button type="button" class="btn-outline btn-sm" id="dir-cd-pres" data-aiuto="Porta il caso al Presidente senza una tua proposta: riceve un avviso (anche il Vicepresidente) e decide dall'app.">🏛 Porto il caso al Presidente senza proposta</button></div>`
      : perPresidenza ? `
        ${gia ? `<p style="font-size:12.5px;color:#555">Hai già risposto (${esc(miaCarica || 'Presidenza')}): ${esc(gia.testo || '')} Puoi rispondere di nuovo: vale l'ultima.</p>` : ''}
        ${sonoVice
          ? `<p style="font-size:12.5px;color:#555">Se segnalare agli organi di vigilanza lo decide il Presidente: di norma ne parlate insieme, sentito il parere del coordinatore ed eventualmente del Direttore, ma la parola è sua. Qui scrivi il tuo parere: resta in cronologia col tuo nome, data e ora, e il Presidente lo vede nel caso.</p>`
          : `<p style="font-size:12.5px;color:#555">Se segnalare agli organi di vigilanza lo decidi tu, come legale rappresentante: di norma ne parli col Vicepresidente, sentito il parere del coordinatore ed eventualmente del Direttore, ma la parola è solo tua. Resta in cronologia col tuo nome (${esc(miaCarica || 'Presidenza')}), data e ora; poi la segreteria prepara la segnalazione.</p>`}
        <label style="font-size:12px">Una nota (facoltativa)</label><textarea id="dir-cd-nota" rows="3" style="width:100%;box-sizing:border-box"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px">
          ${sonoVice
            ? `<button type="button" class="btn-outline btn-sm" id="dir-cd-no" data-aiuto="Registra in cronologia il tuo parere di NON segnalare. Decide il Presidente.">⛔ Parere: non segnalare</button>
          <button type="button" class="btn-primary btn-sm" id="dir-cd-si" data-aiuto="Registra in cronologia il tuo parere di SEGNALARE agli organi di vigilanza. Decide il Presidente.">✅ Parere: segnalare</button>`
            : `<button type="button" class="btn-outline btn-sm" id="dir-cd-no" data-aiuto="Registra in cronologia che decidi di NON segnalare agli organi di vigilanza.">⛔ Decido di non segnalare</button>
          <button type="button" class="btn-primary btn-sm" id="dir-cd-si" data-aiuto="Registra in cronologia che decidi di SEGNALARE agli organi di vigilanza. Da qui la segreteria prepara e protocolla la segnalazione.">✅ Decido di segnalare</button>`}</div>`
      : perCommissione ? `
        ${gia ? `<p style="font-size:12.5px;color:#555">Hai già dato il tuo parere: ${esc(gia.testo || '')} Puoi darlo di nuovo: vale l'ultimo.</p>` : ''}
        <p style="font-size:12.5px;color:#555">Se segnalare agli organi di vigilanza (SPISAL e/o ITL) lo decide solo il Presidente. Qui dai il tuo parere di componente della Commissione Sicurezza: resta in cronologia col tuo nome, data e ora, e il Presidente lo vede nel caso.</p>
        <label style="font-size:12px">Una nota (facoltativa)</label><textarea id="dir-cd-nota" rows="3" style="width:100%;box-sizing:border-box"></textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px">
          <button type="button" class="btn-outline btn-sm" id="dir-cd-no" data-aiuto="Registra in cronologia il tuo parere di NON segnalare. Decide il Presidente.">⛔ Parere: non segnalare</button>
          <button type="button" class="btn-primary btn-sm" id="dir-cd-si" data-aiuto="Registra in cronologia il tuo parere di SEGNALARE agli organi di vigilanza. Decide il Presidente.">✅ Parere: segnalare</button></div>`
      : '<p style="font-size:12.5px;color:#555">Si risponde da dove si gestisce il caso (Zona Coordinatore o app segreteria): qui solo la cronologia.</p>';
    finestra(`⚠️ Cantiere critico n° ${d.id} — segnalazione agli organi di vigilanza`, `
      ${riga('Cantiere', esc(d.cantiere_desc))}
      ${riga('Impresa', esc(d.impresa_nome))}
      ${riga('Evento', dIt(d.data_evento) + ' · tecnico: ' + esc(d.tecnico_nome || '—'))}
      <div style="padding:4px 0;border-bottom:1px solid #f2f2f2;font-size:13px;white-space:pre-wrap"><strong>Note del tecnico:</strong>\n${esc(d.note)}</div>
      ${verbali.length ? riga('Verbali sul cantiere', '<br>' + verbali.map((v) => `${esc(v.nr_verbale)} del ${dIt(v.data_visita)}${v.ipc ? ` — IPC ${esc(v.ipc)}` : ''}${v.segnalazione ? ' — <strong>il tecnico propone la segnalazione</strong>' : ''}`).join('<br>')) : ''}
      <div style="font-weight:600;margin:10px 0 4px">Cronologia</div>
      ${(eventi || []).filter((e) => e.tipo !== 'stato').map((e) => `<div style="font-size:12.5px;padding:3px 0;white-space:pre-wrap"><span style="color:#888">${oraIt(e.created_at)}</span> <strong>${esc(etichettaEvento(e))}</strong>${e.testo ? ' — ' + esc(e.testo) : ''}</div>`).join('') || '<p style="color:#888;font-size:12.5px">Ancora niente.</p>'}
      <hr style="margin:10px 0;border:0;border-top:1px solid #eee">
      ${azioni}`);
    const rispondi = (btn, cosa) => con(btn, async () => {
      const domanda = perDirettore
        ? (cosa === 'segnalare' ? 'PROPONI al Presidente di segnalare agli organi di vigilanza per questo cantiere?' : 'PROPONI al Presidente di non segnalare?')
        : (sonoVice || perCommissione)
          ? (cosa === 'segnalare' ? 'Il tuo PARERE è di segnalare agli organi di vigilanza? Decide il Presidente.' : 'Il tuo PARERE è di non segnalare? Decide il Presidente.')
          : (cosa === 'segnalare' ? 'DECIDI di segnalare agli organi di vigilanza per questo cantiere?' : 'DECIDI di non segnalare?');
      if (!confirm(domanda)) return;
      const { error: e } = perDirettore
        ? await sb.rpc('s_critico_conferma_direttore', { p_id: d.id, p_cosa: cosa, p_nota: ($('dir-cd-nota').value || '').trim() || null })
        : perCommissione
          ? await sb.rpc('s_critico_parere_commissione', { p_id: d.id, p_cosa: cosa, p_nota: ($('dir-cd-nota').value || '').trim() || null })
        : await sb.rpc('s_critico_decide_presidenza', { p_id: d.id, p_cosa: cosa, p_nota: ($('dir-cd-nota').value || '').trim() || null });
      if (e) throw new Error(e.message);
      avviso('Registrato in cronologia.' + (perDirettore ? ' Il caso è passato al Presidente, che decide.' : (sonoVice || perCommissione) ? ' Il Presidente vede il tuo parere: la decisione è sua.' : ' La segreteria lo vede nel caso.'), 'ok');
      chiudi();
      if (!perCommissione) carica();   // il consigliere non ha la pagina Direzione: resta dov'è
    });
    const si = $('dir-cd-si'), no = $('dir-cd-no');
    if (si) si.addEventListener('click', (ev) => rispondi(ev.currentTarget, 'segnalare'));
    if (no) no.addEventListener('click', (ev) => rispondi(ev.currentTarget, 'non_segnalare'));
    const coinvolgi = $('dir-cd-pres');
    if (coinvolgi) coinvolgi.addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      if (!confirm('Porto il caso al Presidente, che decide se segnalare: lui e il Vicepresidente ricevono un avviso e trovano il caso nella loro pagina. Procedo?')) return;
      const { error: e } = await sb.rpc('s_critico_coinvolgi_presidenza', { p_id: d.id, p_nota: null });
      if (e) throw new Error(e.message);
      avviso('Caso portato al Presidente: ha ricevuto un avviso nell\'app.', 'ok');
      chiudi();
      carica();
    }));
  }

  /* ════════════════════════════════════════════════════════════
     2. IL REGISTRO DELLE QUESTIONI IN ATTESA DI DECISIONE
     modo: 'direzione' (chi decide risponde) | 'coord' (chi apre gestisce)
     ════════════════════════════════════════════════════════════ */
  /* L'ARCHIVIO DELLE DECISIONI (14/10/2026, chiesto dall'utente: «sarebbe utile
     vedere le decisioni prese anche in app, per me e per il coordinatore: così
     sembra che spariscano, e invece a volte aprono altre cose da fare»). Le
     questioni chiuse — prese in carico dall'ufficio o chiuse dal second brain
     insieme alla task — con la decisione, chi l'ha presa e quando, chi l'ha
     chiusa, e i SEGUITI: le task nuove nate dalla decisione, che il second brain
     scrive come evento «seguito» della questione. Solo lettura; ognuno vede
     quello che il registro gli lascia vedere (le riservate no, alla segreteria). */
  /* raggruppa per giorno (stringa aaaa-mm-gg in testa al valore), in ordine di data */
  function perData(lista, data, recentiPrima = false) {
    const m = new Map();
    lista.forEach((r) => { const d = String(data(r) || '').slice(0, 10); if (!m.has(d)) m.set(d, []); m.get(d).push(r); });
    return [...m.entries()].sort((a, b) => (recentiPrima ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0])));
  }

  async function archivioDecisioni(box, decBadge) {
    if (!box) return;
    const sb = window.sb;
    box.textContent = 'Carico…';
    const { data, error } = await sb.from('s_decisioni')
      .select('id, questione, decisione, decisa_da, decisa_il, chiusa_da, chiusa_il, decisore, riservata, aperta_il, aperta_da_nome, aperta_da')
      .eq('stato', 'chiusa').order('decisa_il', { ascending: false, nullsFirst: false }).limit(150);
    if (error) { box.innerHTML = `<span style="color:#c0392b">Non sono riuscito a leggere l'archivio: ${esc(error.message)}</span>`; return; }
    const righe = data || [];
    if (!righe.length) { box.textContent = 'Ancora nessuna decisione chiusa.'; return; }
    const { data: ev, error: e2 } = await sb.from('s_decisioni_eventi').select('decisione_id, testo, created_at')
      .eq('tipo', 'seguito').in('decisione_id', righe.map((r) => r.id)).order('created_at');
    const seguiti = new Map();
    (ev || []).forEach((x) => { if (!seguiti.has(x.decisione_id)) seguiti.set(x.decisione_id, []); seguiti.get(x.decisione_id).push(x); });
    const chiusaDa = (r) => {
      const c = String(r.chiusa_da || '');
      if (/second brain/i.test(c)) return 'chiusa insieme alla task nel second brain';
      return `presa in carico${c ? ' da ' + esc(c) : ''}`;
    };
    box.innerHTML = `${e2 ? `<div style="color:#c0392b;margin-bottom:6px">Non sono riuscito a leggere i seguiti: ${esc(e2.message)}</div>` : ''}
      ${perData(righe, (r) => r.decisa_il || r.chiusa_il, true).map(([d, gruppo]) => `<div style="padding:6px 0 2px;border-top:1px solid #f3ece6;color:#333">
        <strong>✅ decise il ${dIt(d)}</strong>
        <ul style="margin:3px 0 0 18px;padding:0">${gruppo.map((r) => {
          const seg = seguiti.get(r.id) || [];
          return `<li style="margin:4px 0;line-height:1.4">${esc(r.questione || '')}${r.riservata ? ' 🔒' : ''}<span style="color:#555">: ${esc(r.decisione || '—')}</span>
            ${seg.map((x) => `<div style="color:#2d5f8a">➡️ seguito: ${esc(x.testo || '')}</div>`).join('')}
            <div style="font-size:11px;color:#999">${esc(r.decisa_da || '')} · ${decBadge(r.decisore)} · ${chiusaDa(r)}${r.chiusa_il ? ' il ' + dIt(r.chiusa_il) : ''} · <a href="#" data-cron-arch="${r.id}" style="color:#999">cronologia</a></div></li>`;
        }).join('')}</ul></div>`).join('')}`;
    box.querySelectorAll('[data-cron-arch]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); cronologia(Number(a.dataset.cronArch)); }));
  }

  async function decisioniBox(host, modo) {
    if (!host) return { attesa: 0, daPrendere: 0 };
    const sb = window.sb;
    const R = await ruoli();
    let righe = [], auto = { autorizzazioni: [], critici: [] }, errore = null;
    try {
      const { data, error } = await sb.from('s_decisioni').select('*').in('stato', ['proposta', 'aperta', 'rinviata', 'decisa', 'incontro']).order('aperta_il');
      if (error) throw new Error(error.message);
      righe = data || [];
      if (R.direttore || R.coord || R.segr) { try { auto = await inAttesa(); } catch (e) { console.warn('in attesa:', e); } }
      // anteprima «Vedi come…»: le sole questioni di quel ruolo; autorizzazioni e conferme sono del Direttore
      if (modo === 'direzione' && come()) {
        /* (15/10/2026) il Direttore vede anche le questioni che ha aperto lui per altri */
        let dirEmail = '';
        if (come() === 'direttore') {
          try { const { data: c } = await sb.from('s_config').select('valore').eq('chiave', 'direttore_email').maybeSingle(); dirEmail = String((c && c.valore) || '').toLowerCase(); } catch (_e) { dirEmail = ''; }
        }
        righe = righe.filter((r) => r.decisore === come() || (dirEmail && String(r.aperta_da || '').toLowerCase() === dirEmail));
        if (come() === 'presidenza') auto = { autorizzazioni: [], critici: [] };
      }
    } catch (e) { errore = e.message || String(e); }
    if (errore) {
      host.innerHTML = `<div class="card" style="border-left:4px solid #c0392b"><h3>📋 Questioni in attesa di decisione</h3><p style="font-size:13px;color:#c0392b;margin:0">Non sono riuscito a leggere il registro: ${esc(errore)}</p></div>`;
      return { attesa: 0, daPrendere: 0 };
    }
    const T = oggi();
    // una lista sola: automatiche + manuali, ordinate per giorni di attesa
    const lista = [];
    (auto.autorizzazioni || []).forEach((a) => lista.push({ k: 'auto', gg: giorni(a.dal), testo: `Autorizzazione: ${a.tipo} n° ${a.progressivo != null ? a.progressivo : 'm' + a.id} · ${a.chi}`, chi: 'segreteria', decisore: 'direttore', link: a.link, dal: a.dal }));
    (auto.critici || []).forEach((c) => lista.push({ k: 'auto', gg: giorni(c.dal), testo: `${R.presidenza && !R.direttore ? 'Decisione' : 'Proposta'} sulla segnalazione agli organi di vigilanza: ${c.impresa || '—'} — ${c.cantiere || ''}`, chi: 'segreteria', decisore: 'direttore', critico: c.id, dal: c.dal }));
    const aperte = righe.filter((r) => r.stato === 'aperta' || (r.stato === 'rinviata' && r.rinviata_al && r.rinviata_al <= T));
    const rinviate = righe.filter((r) => r.stato === 'rinviata' && r.rinviata_al && r.rinviata_al > T);
    const decise = righe.filter((r) => r.stato === 'decisa');
    const incontri = righe.filter((r) => r.stato === 'incontro');
    aperte.forEach((r) => lista.push({ k: 'man', gg: giorni(r.aperta_il), r, testo: r.questione, chi: r.aperta_da_nome || r.aperta_da, decisore: r.decisore, link: r.link, dal: r.aperta_il }));
    const altaDi = (x) => (x.r && x.r.priorita === 'alta' ? 0 : 1);
    const entroDi = (x) => (x.r && x.r.entro_il) || '9999-12-31';
    const ORD = {
      prio: (a, b) => altaDi(a) - altaDi(b) || (b.gg || 0) - (a.gg || 0),
      n: (a, b) => ((a.r && a.r.id) || 0) - ((b.r && b.r.id) || 0),
      t: (a, b) => String(a.testo || '').localeCompare(String(b.testo || ''), 'it'),
      e: (a, b) => entroDi(a).localeCompare(entroDi(b)) || (b.gg || 0) - (a.gg || 0),
      g: (a, b) => (b.gg || 0) - (a.gg || 0),
    };
    lista.sort(ORD[_ordQ] || ORD.prio);
    const scadutaDi = (x) => !!(x.r && x.r.entro_il && x.r.entro_il < T);
    const nAlta = lista.filter((x) => altaDi(x) === 0).length, nScad = lista.filter(scadutaDi).length;
    if ((_filtroQ === 'alta' && !nAlta) || (_filtroQ === 'scadute' && !nScad)) _filtroQ = 'tutte';
    const vista = lista.filter((x) => _filtroQ === 'alta' ? altaDi(x) === 0 : _filtroQ === 'scadute' ? scadutaDi(x) : true);

    const anteprima = modo === 'direzione' && !!come();   // si guarda la pagina di un altro ruolo: niente pulsanti, per rispondere serve il suo accesso
    const puoRispondere = (dec) => !anteprima && ((dec === 'direttore' && R.direttore) || (dec === 'presidenza' && R.presidenza) || (dec === 'commissione' && (R.coord || R.segr))
      || (dec === 'segreteria' && R.segr) || (dec === 'coordinatore' && R.coord));
    const gestisce = !anteprima && (R.coord || R.segr);
    /* (15/10/2026) il Direttore gestisce le questioni che ha aperto lui: priorità, titolo, ritiro e presa in carico (la RLS fa lo stesso) */
    const mia = (r) => !!r && String(r.aperta_da || '').toLowerCase() === String(R.email || '').toLowerCase();
    const gestisceR = (r) => gestisce || (!anteprima && R.direttore && mia(r));
    const apreQuestioni = !anteprima && ((R.coord || R.segr) ? modo === 'coord' : (R.direttore && modo === 'direzione'));
    const chiCorto = (c) => String(c || '—').replace(/\s*\(dal vault\)/, '').replace(/^Segreteria Area Sicurezza$/, 'Segreteria');
    const decBadge = (d) => `<span style="font-size:10.5px;text-transform:uppercase;letter-spacing:.3px;color:#888">${esc(DECISORI[d] || d)}</span>`;

    /* LA RIGA (26/09/2026, proposta B scelta dall'utente: «elenco che si apre»).
       Chiusa: titolo su due righe al massimo, una riga di dati (priorità alta,
       scadenza, giorni di attesa in grigio), barra rossa a sinistra se la priorità
       è alta. Un tocco la apre: riassunto, chi l'ha aperta, cronologia e i
       pulsanti. I giorni sono un dato, non un allarme: niente pillole colorate. */
    const rigaHtml = (x, i) => {
      const r = x.r;
      const id = r ? String(r.id) : 'a' + i;
      const apertaQ = _aperteQ.has(id);
      const alta = !!(r && r.priorita === 'alta');
      const apri = x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener" class="btn-outline btn-sm" style="text-decoration:none" data-aiuto="Apre la pratica nell'app che la gestisce, con lo stesso accesso.">Apri la pratica ↗</a>` : '';
      const critico = x.critico ? `<button type="button" class="btn-primary btn-sm" data-crit-apri="${x.critico}" data-aiuto="Apre il caso critico: verbali, cronologia e i pulsanti della proposta (Direttore) o della decisione (Presidente).">Apri il caso</button>` : '';
      const azioni = [];
      if (r && puoRispondere(r.decisore)) {
        azioni.push(`<button type="button" class="btn-primary btn-sm" data-rispondi="${r.id}" data-aiuto="Apre due righe per scrivere la decisione: resta col tuo nome, data e ora, e chi ha aperto la questione riceve un avviso.">✅ Decidi</button>`);
        azioni.push(`<button type="button" class="btn-outline btn-sm" data-rispondi="${r.id}" data-rinvia="1" data-aiuto="Rinvia la questione a una data: fino a quel giorno non compare fra quelle in attesa, poi torna con i giorni contati da quando è stata aperta.">⏳ Rinvia</button>`);
      }
      if (r && gestisceR(r)) azioni.push(`<button type="button" class="btn-outline btn-sm" data-gestisci="${r.id}" data-aiuto="Apre le tre cose che spettano a ufficio e coordinatore: la priorità, il titolo, il ritiro dal registro.">Gestisci ▾</button>`);
      const scad = r && r.entro_il ? (r.entro_il < T ? `<span style="color:#b35c00;font-weight:600">scaduta il ${dIt(r.entro_il)}</span>` : `entro il ${dIt(r.entro_il)}`) : '';
      const rinv = r && r.stato === 'rinviata' ? `<span style="color:#8e44ad">rinviata al ${dIt(r.rinviata_al)}</span>` : '';
      const meta = [alta ? '<span class="dq-chip dq-alta" title="priorità alta, impostata da ufficio o coordinatore">alta</span>' : '', x.k === 'auto' ? '<span class="dq-chip dq-auto" title="riga che il database ricava da sola dalle pratiche">automatica</span>' : '', scad, rinv, x.gg != null ? `${x.gg} g di attesa` : ''].filter(Boolean).join(' · ');
      const riservata = r && r.riservata ? ' <span title="riservata: la vedono Direttore e coordinatore" style="font-size:11px">🔒</span>' : '';
      const cellaEntro = x.k === 'auto' ? '<span class="dq-chip dq-auto">automatica</span>' : rinv || scad || '<span style="color:#aaa">—</span>';
      /* il riassunto: il dettaglio, tolta la parte che ripete il titolo (le
         questioni importate dal second brain hanno il titolo in testa al dettaglio) */
      let riass = r && r.dettaglio ? String(r.dettaglio).trim() : '';
      const tit = r ? String(r.questione || '').trim() : '';
      if (riass && tit && riass.startsWith(tit)) riass = riass.slice(tit.length).replace(/^[\s—–-]+/, '');
      if (riass && tit && riass === tit) riass = '';
      return `<div class="dq-voce${alta ? ' dq-alta-b' : ''}${apertaQ ? ' dq-aperta' : ''}" data-apri-q="${id}" data-aiuto="Un tocco apre la questione: riassunto, chi l'ha aperta e i pulsanti. Un altro la chiude.">
        <div class="dq-riga1"><span class="dq-c dq-c-p" title="${alta ? 'priorità alta' : 'priorità normale'}"><span class="dq-pallino${alta ? ' on' : ''}"></span></span><span class="dq-c dq-c-n">${r ? r.id : ''}</span><div class="dq-titolo${apertaQ ? '' : ' dq-clamp'}">${esc(x.testo)}${riservata}</div><span class="dq-c dq-c-e">${cellaEntro}</span><span class="dq-c dq-c-g">${x.gg != null ? x.gg + ' g' : '—'}</span><span class="dq-c dq-c-chi">${esc(chiCorto(x.chi))}</span><span class="dq-freccia">▾</span></div>
        <div class="dq-meta">${meta}</div>
        <div class="dq-dett"${apertaQ ? '' : ' hidden'}>
          ${riass ? `<div class="dq-riass">${esc(riass)}</div>` : ''}
          <div class="dq-meta2">${decBadge(x.decisore)} · aperta ${x.dal ? 'il ' + dIt(x.dal) : ''} da ${esc(x.chi || '—')}${r && r.riguarda ? ' · riguarda: ' + esc(r.riguarda) : ''}${r ? ` · <a href="#" data-cron="${r.id}" style="color:#888">cronologia</a>` : ''}</div>
          <div class="dq-azioni">${apri}${critico}${azioni.join('')}</div>
          <div id="dir-menu-${id}"></div>
          <div id="dir-risp-${id}"></div>
        </div></div>`;
    };
    const rigaDecisa = (r) => `<div data-dec-decisa="1" style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;padding:8px 0;border-top:1px solid #f0e6dd">
        <span style="background:#e8f5e0;color:#2d7a06;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700">DECISA</span>
        <div style="flex:1;min-width:240px;font-size:13px;line-height:1.4"><div>${esc(r.questione)}${r.riservata ? ' 🔒' : ''}</div>
          <div style="white-space:pre-wrap;color:#333;margin-top:2px"><strong>${esc(r.decisa_da || '')}</strong> il ${oraIt(r.decisa_il)}: ${esc(r.decisione || '')}</div>
          <div style="font-size:11.5px;color:#888">${decBadge(r.decisore)} · aperta il ${dIt(r.aperta_il)} da ${esc(r.aperta_da_nome || r.aperta_da)} · <a href="#" data-cron="${r.id}" style="color:#888">cronologia</a></div></div>
        ${gestisceR(r) ? `<button type="button" class="btn-primary btn-sm" data-presa="${r.id}" data-aiuto="Dichiara che la decisione è stata letta e messa in pratica: la riga esce dal registro e resta in cronologia con chi l'ha presa in carico e quando.">✓ Presa in carico</button>` : ''}</div>`;
    const rigaIncontro = (r) => `<div data-dec-incontro="1" style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;padding:8px 0;border-top:1px solid #f0e6dd">
        <span style="background:#f3e8f8;color:#8e44ad;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700">📅 INCONTRO PROPOSTO</span>
        <div style="flex:1;min-width:240px;font-size:13px;line-height:1.4"><div>${esc(r.questione)}${r.riservata ? ' 🔒' : ''}${r.priorita === 'alta' ? ' <span style="background:#fdeaea;color:#c0392b;border-radius:6px;padding:1px 7px;font-size:10.5px;font-weight:700">⚠️ ALTA</span>' : ''}</div>
          <div style="white-space:pre-wrap;color:#333;margin-top:2px"><strong>${esc(r.decisa_da || '')}</strong> il ${oraIt(r.decisa_il)}${r.incontro_data ? `: propone il <strong>${dIt(r.incontro_data)}</strong>` : ''}${r.decisione ? (r.incontro_data ? ' — ' : ': ') + esc(r.decisione) : ''}</div>
          <div style="font-size:11.5px;color:#888">${decBadge(r.decisore)} · aperta il ${dIt(r.aperta_il)} da ${esc(r.aperta_da_nome || r.aperta_da)} · <a href="#" data-cron="${r.id}" style="color:#888">cronologia</a></div></div>
        ${gestisceR(r) ? `<button type="button" class="btn-primary btn-sm" data-presa="${r.id}" data-aiuto="Segna che l'incontro si è tenuto (o che la questione è comunque chiusa): la riga esce dal registro e resta in cronologia.">✓ Incontro fatto</button>` : ''}</div>`;

    /* nell'anteprima «come Direttore» il pulsante si vede, spento: aprire spetta al suo accesso
       (dalla segreteria la questione risulterebbe aperta da cptpd@) */
    const nuovaAnteprima = anteprima && come() === 'direttore'
      ? `<div style="margin:6px 0 10px"><button type="button" class="btn-primary btn-sm" disabled data-aiuto="In anteprima il pulsante è spento: la questione la apre il Direttore col suo accesso, e risulta aperta da lui.">➕ Nuova questione</button> <span style="font-size:11.5px;color:#888">(anteprima: col suo accesso il Direttore apre qui le questioni per Presidenza, Commissione, segreteria o coordinatore)</span></div>` : '';
    const nuova = (apreQuestioni ? `<div style="margin:6px 0 10px"><button type="button" class="btn-primary btn-sm" id="dir-nuova" data-aiuto="${R.direttore && !(R.coord || R.segr) ? 'Apre il modulo per scrivere una questione che aspetta una decisione della Presidenza, della Commissione, della segreteria o del coordinatore. Da quel momento conta i giorni di attesa, e chi decide riceve un avviso.' : 'Apre il modulo per scrivere una questione che aspetta una decisione del Direttore, della Presidenza o della Commissione. Da quel momento conta i giorni di attesa.'}">➕ Nuova questione</button><div id="dir-nuova-form"></div></div>` : '') || nuovaAnteprima;

    /* LE PROPOSTE (25/09/2026, chiesto dall'utente): le task del second brain che
       aspettano il Direttore entrano qui come proposte, che vede SOLO la segreteria.
       Una casella per riga: spuntata = la questione diventa visibile a Direttore e
       coordinatore; «✕» la scarta scrivendo perché. Così nel registro va solo ciò
       che la segreteria ritiene opportuno, anche se la task l'ha scritta altri. */
    const proposte = R.segr && modo === 'coord' ? righe.filter((r) => r.stato === 'proposta') : [];
    const rigaProposta = (r) => `<div data-prop="${r.id}" style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;padding:8px 0;border-top:1px solid #e9eef3">
        <label style="display:inline-flex;align-items:center;gap:6px;margin:2px 0 0;text-transform:none;letter-spacing:0;font-size:12px;font-weight:600;color:#456;cursor:pointer"><input type="checkbox" data-pub="${r.id}" style="width:18px;height:18px;margin:0;accent-color:#e7500f" data-aiuto="Spuntando, la questione diventa visibile a Direttore e coordinatore e conta i giorni dalla data indicata. Fino ad allora la vedi solo tu."> rendi visibile</label>
        <div style="flex:1;min-width:240px;font-size:13px;line-height:1.4">
          <div data-testo>${esc(r.questione)}</div>
          <div style="font-size:11.5px;color:#888">${esc(r.riguarda || '')}${r.entro_il ? ' · entro il ' + dIt(r.entro_il) : ''} · in attesa dal <input type="date" data-dal="${r.id}" value="${esc(r.aperta_il || '')}" style="width:auto;font-size:11.5px;padding:1px 4px" data-aiuto="La data da cui la questione aspetta: da qui si contano i giorni. Correggila se quella letta dalla task è sbagliata."> (${giorni(r.aperta_il) != null ? giorni(r.aperta_il) + ' g' : '—'})</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn-outline btn-sm" data-modifica="${r.id}" data-aiuto="Riscrive il testo della questione prima di renderla visibile: la task del second brain resta com'è.">✏️</button>
          <button type="button" class="btn-outline btn-sm" data-scarta="${r.id}" data-aiuto="Scarta la proposta scegliendo perché: se è già risolta il second brain chiude la task; se non è materia per il Direttore o è un doppione, la task resta aperta. Non viene riproposta.">✕ Scarta</button></div></div>`;
    const boxProposte = proposte.length ? `<details open style="margin:8px 0 12px;padding:8px 12px;border:1px solid #d6e0ea;border-radius:8px;background:#f5f8fb">
        <summary style="cursor:pointer;font-size:13px;font-weight:600;color:#345">📥 Proposte da spuntare — ${proposte.length} task del second brain che aspettano il Direttore <span style="font-weight:400;color:#678">(le vedi solo tu: spunta quelle da rendere visibili, scarta le altre)</span></summary>
        ${proposte.map(rigaProposta).join('')}</details>` : (R.segr && modo === 'coord' ? '<p style="font-size:12px;color:#888;margin:4px 0 10px">📥 Nessuna proposta da spuntare: le task del second brain che aspettano il Direttore arrivano qui tre volte al giorno.</p>' : '');
    const intro = modo === 'coord'
      ? 'Quello che aspetta una decisione di Direttore, Presidenza o Commissione Sicurezza. Le righe <em>automatiche</em> vengono dalle pratiche (autorizzazioni, proposte e decisioni sui cantieri critici); le altre le scrivete voi. Si ordina per giorni di attesa.'
      : 'Quello che aspetta una tua decisione, ordinato per giorni di attesa. Le righe <em>automatiche</em> vengono dalle pratiche; le altre le hanno scritte coordinatore e segreteria, o le hai aperte tu per altri. Rispondi qui: decidi, oppure rinvia a una data. Le questioni che apri tu le gestisci tu, e quando hanno risposta le prendi in carico.';
    host.innerHTML = `<div class="card" style="border-left:4px solid #e7500f">
      <h3>📋 Questioni in attesa di decisione ${lista.length ? `<span style="color:#b35c00">— ${lista.length} in attesa</span>` : '<span style="color:#2d7a06">— niente in attesa</span>'}</h3>
      <p style="font-size:12.5px;color:#555;margin:0 0 6px">${intro}</p>
      ${nuova}
      ${boxProposte}
      ${lista.length ? `<div class="dq-filtri">${[['tutte', 'Tutte', lista.length], ['alta', 'Alta priorità', nAlta], ['scadute', 'Scadute', nScad]].filter((f) => f[0] === 'tutte' || f[2]).map(([v, t, n]) => `<button type="button" class="dq-filtro${_filtroQ === v ? ' on' : ''}" data-filtroq="${v}" data-aiuto="Mostra solo queste questioni; «Tutte» le rimette tutte.">${t} <b>${n}</b></button>`).join('')}</div>
      <div class="dq-intest"><span data-ordq="prio" title="priorità alta in cima, poi per giorni di attesa">●</span><span data-ordq="n">N°</span><span data-ordq="t">Questione</span><span data-ordq="e">Entro il</span><span data-ordq="g">In attesa</span><span>Aperta da</span><span></span></div>` : ''}
      ${vista.map(rigaHtml).join('') || '<p style="font-size:13px;color:#555;margin:6px 0 0">Nessuna questione aperta.</p>'}
      ${decise.length ? `<div style="font-size:12px;font-weight:600;color:#565c66;margin-top:12px">Decise, ${gestisce ? 'da prendere in carico' : 'in attesa che l\'ufficio le prenda in carico'} (${decise.length})</div>${decise.map(rigaDecisa).join('')}` : ''}
      ${incontri.length ? `<div style="font-size:12px;font-weight:600;color:#565c66;margin-top:12px">Incontro proposto (${incontri.length})</div>${incontri.map(rigaIncontro).join('')}` : ''}
      ${rinviate.length ? `<div style="font-size:12px;font-weight:600;color:#565c66;margin-top:12px">Rinviate (${rinviate.length}), con la data e la nota di chi decide</div>${perData(rinviate, (r) => r.rinviata_al).map(([d, gruppo]) => `<div style="font-size:12.5px;color:#444;padding:6px 0 2px;border-top:1px solid #f0e6dd"><strong>⏳ ${dIt(d)}</strong><ul style="margin:3px 0 0 18px;padding:0">${gruppo.map((r) => `<li style="margin:2px 0">${esc(r.questione)}${r.decisione ? `<span style="color:#777">: ${esc(r.decisione)}</span>` : ''} <span style="font-size:10.5px;color:#aaa">· ${esc(DECISORI[r.decisore] || r.decisore || '')}</span></li>`).join('')}</ul></div>`).join('')}` : ''}
      <details id="dq-archivio"${_archAperto ? ' open' : ''} style="margin-top:14px;border-top:1px solid #f0e6dd;padding-top:8px">
        <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:#565c66" data-aiuto="Le questioni già decise e chiuse, dalla più recente: che cosa si è deciso, chi e quando, e che cosa ne è seguito. Non si cambia niente da qui.">📜 Decisioni prese (archivio)</summary>
        <div id="dq-arch-corpo" style="font-size:12.5px;color:#888;padding:6px 0">…</div>
      </details>
    </div>`;

    host.querySelectorAll('[data-ordq]').forEach((h) => { if (h.dataset.ordq === _ordQ) h.classList.add('on'); h.addEventListener('click', () => { _ordQ = h.dataset.ordq; decisioniBox(host, modo); }); });
    host.querySelectorAll('[data-filtroq]').forEach((b) => b.addEventListener('click', () => { _filtroQ = b.dataset.filtroq; decisioniBox(host, modo); }));
    const arch = host.querySelector('#dq-archivio');
    if (arch) {
      arch.addEventListener('toggle', () => { _archAperto = arch.open; if (arch.open) archivioDecisioni(arch.querySelector('#dq-arch-corpo'), decBadge); });
      if (arch.open) archivioDecisioni(arch.querySelector('#dq-arch-corpo'), decBadge);
    }
    host.querySelectorAll('[data-crit-apri]').forEach((b) => b.addEventListener('click', () => apriCritico(Number(b.dataset.critApri))));
    host.querySelectorAll('[data-cron]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); cronologia(Number(a.dataset.cron)); }));
    /* il tocco sulla riga la apre o la chiude; i pulsanti e i link dentro non la chiudono */
    host.querySelectorAll('[data-apri-q]').forEach((v) => v.addEventListener('click', (e) => {
      if (e.target.closest('.dq-dett, button, a, select, input, textarea, label')) return;
      const id = v.dataset.apriQ; const aperta = v.classList.toggle('dq-aperta');
      if (aperta) _aperteQ.add(id); else _aperteQ.delete(id);
      const d = v.querySelector('.dq-dett'); if (d) d.hidden = !aperta;
      const t = v.querySelector('.dq-titolo'); if (t) t.classList.toggle('dq-clamp', !aperta);
    }));
    host.querySelectorAll('[data-rispondi]').forEach((b) => b.addEventListener('click', () => formRisposta(Number(b.dataset.rispondi), host, modo, b.dataset.rinvia ? 'rinvio' : 'decido')));
    /* «Gestisci» (26/09/2026, al posto di «Ritira»): priorità, titolo, ritiro */
    host.querySelectorAll('[data-gestisci]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.gestisci); const r = righe.find((q) => q.id === id); const slot = $('dir-menu-' + id);
      if (!slot || !r) return;
      if (slot.innerHTML) { slot.innerHTML = ''; return; }
      slot.innerHTML = `<div class="dq-menu">
        <button type="button" data-m="prio" data-aiuto="Cambia il grado di priorità: la «alta» mette la barra rossa e l'etichetta. Lo imposta l'ufficio o il coordinatore, mai chi decide.">${r.priorita === 'alta' ? '⬇️ Priorità: da alta a normale' : '⬆️ Priorità: da normale ad alta'}</button>
        <button type="button" data-m="titolo" data-aiuto="Riscrive il titolo della questione, in una riga. Il riassunto sotto resta com'è.">✏️ Modifica il titolo</button>
        <button type="button" data-m="ritira" data-aiuto="Toglie la questione dal registro scegliendo perché: «già risolta» chiude anche la task nel second brain, le altre la lasciano aperta. Resta in cronologia come ritirata.">🗑 Ritira dal registro</button></div>`;
      slot.querySelector('[data-m="prio"]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
        const { error } = await sb.from('s_decisioni').update({ priorita: r.priorita === 'alta' ? 'normale' : 'alta' }).eq('id', id);
        if (error) throw new Error(error.message);
        avviso('Priorità aggiornata.', 'ok'); await decisioniBox(host, modo); dopoCambio();
      }));
      slot.querySelector('[data-m="titolo"]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
        const nuovo = prompt('Il titolo della questione (una riga, breve):', r.questione || '');
        if (nuovo == null || !nuovo.trim()) return;
        const { error } = await sb.from('s_decisioni').update({ questione: nuovo.trim().slice(0, 240) }).eq('id', id);
        if (error) throw new Error(error.message);
        avviso('Titolo aggiornato.', 'ok'); await decisioniBox(host, modo);
      }));
      slot.querySelector('[data-m="ritira"]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
        const rit = await chiediRitiro('Togli dal registro la questione n° ' + id, 'risolta');
        if (!rit) return;
        const { error } = await sb.from('s_decisioni').update({ stato: 'ritirata', ...rit }).eq('id', id);
        if (error) throw new Error(error.message);
        avviso('Questione ritirata.', 'ok'); await decisioniBox(host, modo); dopoCambio();
      }));
    }));
    host.querySelectorAll('[data-ritira]').forEach((b) => b.addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const rit = await chiediRitiro('Togli dal registro la questione n° ' + b.dataset.ritira, 'risolta');
      if (!rit) return;
      const { error } = await sb.from('s_decisioni').update({ stato: 'ritirata', ...rit }).eq('id', Number(b.dataset.ritira));
      if (error) throw new Error(error.message);
      avviso('Questione ritirata.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    })));
    host.querySelectorAll('[data-prio]').forEach((sel) => sel.addEventListener('change', async () => {
      const id = Number(sel.dataset.prio);
      const { error } = await sb.from('s_decisioni').update({ priorita: sel.value }).eq('id', id);
      if (error) { avviso('Non riuscito: ' + error.message, 'err'); return; }
      avviso('Priorità aggiornata.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    }));
    host.querySelectorAll('[data-presa]').forEach((b) => b.addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const { error } = await sb.from('s_decisioni').update({ stato: 'chiusa' }).eq('id', Number(b.dataset.presa));
      if (error) throw new Error(error.message);
      avviso('Presa in carico: la decisione resta in cronologia.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    })));
    const bn = $('dir-nuova'); if (bn) bn.addEventListener('click', () => formNuova(host, modo, R));
    /* le proposte: spunta, correggi, scarta */
    host.querySelectorAll('[data-pub]').forEach((cb) => cb.addEventListener('change', async () => {
      if (!cb.checked) return;
      const id = Number(cb.dataset.pub);
      const dal = host.querySelector(`[data-dal="${id}"]`);
      cb.disabled = true;
      const { error } = await sb.from('s_decisioni').update({ stato: 'aperta', aperta_il: (dal && dal.value) || undefined }).eq('id', id);
      if (error) { cb.checked = false; cb.disabled = false; avviso('Non riuscito: ' + error.message, 'err'); return; }
      avviso('Ora la vedono Direttore e coordinatore.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    }));
    host.querySelectorAll('[data-dal]').forEach((inp) => inp.addEventListener('change', async () => {
      /* il campo vuoto (cancellato, o a metà mentre si scrive la data) non si
         salva: aperta_il è obbligatoria, e il 26/09 il null è stato rifiutato
         cinque volte col messaggio inglese del database */
      if (!inp.value) { inp.value = inp.defaultValue; return; }
      const { error } = await sb.from('s_decisioni').update({ aperta_il: inp.value }).eq('id', Number(inp.dataset.dal));
      if (error) { inp.value = inp.defaultValue; avviso('Data non salvata: ' + error.message, 'err'); return; }
      inp.defaultValue = inp.value;
      avviso('Data aggiornata.', 'ok');
    }));
    host.querySelectorAll('[data-modifica]').forEach((b) => b.addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const riga = b.closest('[data-prop]'); const attuale = riga ? riga.querySelector('[data-testo]').textContent : '';
      const nuovo = prompt('Il testo della questione (una riga):', attuale);
      if (nuovo == null || !nuovo.trim()) return;
      const { error } = await sb.from('s_decisioni').update({ questione: nuovo.trim().slice(0, 240) }).eq('id', Number(b.dataset.modifica));
      if (error) throw new Error(error.message);
      await decisioniBox(host, modo);
    })));
    host.querySelectorAll('[data-scarta]').forEach((b) => b.addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const rit = await chiediRitiro('Scarta la proposta', null);
      if (!rit) return;
      const { error } = await sb.from('s_decisioni').update({ stato: 'ritirata', ...rit }).eq('id', Number(b.dataset.scarta));
      if (error) throw new Error(error.message);
      avviso('Proposta scartata.', 'ok'); await decisioniBox(host, modo);
    })));
    return { attesa: lista.length, daPrendere: decise.length + incontri.length };
  }

  function formRisposta(id, host, modo, cosa) {
    const slot = $('dir-risp-' + id); if (!slot) return;
    if (slot.innerHTML && !cosa) { slot.innerHTML = ''; return; }
    if (slot.innerHTML && slot.dataset.cosa === cosa) { slot.innerHTML = ''; slot.dataset.cosa = ''; return; }
    slot.dataset.cosa = cosa || '';
    const domani = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
    const oggiV = oggi();
    slot.innerHTML = `<div style="margin-top:6px;padding:8px;border:1px solid #f0e6dd;border-radius:8px;background:#fffaf6">
      <label style="font-size:12px">La decisione, oppure una nota sul rinvio o sull'incontro</label><textarea id="dir-rt-${id}" rows="3" style="width:100%;box-sizing:border-box"></textarea>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
        <button type="button" class="btn-primary btn-sm" data-decido="${id}" data-aiuto="Registra la decisione col tuo nome, data e ora. Chi ha aperto la questione riceve un avviso e la prende in carico.">✅ Decido</button>
        <span style="font-size:12px;color:#666">oppure, scegliendo una data qui sotto</span>
        <input type="date" id="dir-rd-${id}" min="${domani}" style="width:auto;font-size:12px">
        <button type="button" class="btn-outline btn-sm" data-rinvio="${id}" data-aiuto="Rinvia la questione alla data scelta (deve essere futura): fino a quel giorno non compare fra quelle in attesa, poi torna con i giorni contati da quando è stata aperta.">⏳ Rinvio a questa data</button>
        <input type="date" id="dir-ri-${id}" min="${oggiV}" style="width:auto;font-size:12px">
        <button type="button" class="btn-outline btn-sm" data-incontro="${id}" data-aiuto="Propone un incontro a coordinatore e segreteria per discuterne insieme, invece di decidere subito. La data è facoltativa: puoi anche solo segnalare che serve un incontro. Loro ricevono un avviso.">📅 Propongo un incontro</button>
        <button type="button" class="btn-outline btn-sm" data-annulla="${id}">Annulla</button></div></div>`;
    slot.querySelector('[data-annulla]').addEventListener('click', () => { slot.innerHTML = ''; slot.dataset.cosa = ''; });
    if (cosa === 'rinvio') { const d = $('dir-rd-' + id); if (d) d.focus(); } else { const t = $('dir-rt-' + id); if (t) t.focus(); }
    slot.querySelector('[data-decido]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const testo = ($('dir-rt-' + id).value || '').trim();
      if (!testo) { avviso('Scrivi la decisione.', 'warn'); return; }
      if (!confirm('Registro la decisione col tuo nome, data e ora?')) return;
      const { error } = await window.sb.rpc('s_decisione_rispondi', { p_id: id, p_esito: 'decisa', p_testo: testo });
      if (error) throw new Error(error.message);
      avviso('Decisione registrata.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    }));
    slot.querySelector('[data-rinvio]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const al = $('dir-rd-' + id).value;
      if (!al) { avviso('Scegli la data a cui rinviare.', 'warn'); return; }
      const { error } = await window.sb.rpc('s_decisione_rispondi', { p_id: id, p_esito: 'rinviata', p_testo: ($('dir-rt-' + id).value || '').trim() || null, p_rinvio_al: al });
      if (error) throw new Error(error.message);
      avviso('Rinviata al ' + dIt(al) + '.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    }));
    slot.querySelector('[data-incontro]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const al = $('dir-ri-' + id).value || null;
      if (!confirm('Propongo un incontro a coordinatore e segreteria' + (al ? ' per il ' + dIt(al) : '') + '?')) return;
      const { error } = await window.sb.rpc('s_decisione_rispondi', { p_id: id, p_esito: 'incontro', p_testo: ($('dir-rt-' + id).value || '').trim() || null, p_rinvio_al: al });
      if (error) throw new Error(error.message);
      avviso('Incontro proposto: coordinatore e segreteria hanno ricevuto un avviso.', 'ok'); await decisioniBox(host, modo); dopoCambio();
    }));
  }

  function formNuova(host, modo, R) {
    const slot = $('dir-nuova-form'); if (!slot) return;
    if (slot.innerHTML) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<div style="margin-top:8px;padding:10px;border:1px solid #f0e6dd;border-radius:8px;background:#fffaf6;color:#222">
      <label style="font-size:12px">La questione, in una riga *</label><input id="dn-q" maxlength="240" style="width:100%;box-sizing:border-box" placeholder="Es. Si rinnova il contratto del tecnico X per il 2027?">
      <label style="font-size:12px;margin-top:6px">Contesto (facoltativo)</label><textarea id="dn-d" rows="3" style="width:100%;box-sizing:border-box" placeholder="Quello che serve sapere per decidere: fatti, numeri, alternative."></textarea>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-top:6px">
        <div><label style="font-size:12px">Riguarda</label><input id="dn-r" maxlength="120" style="width:100%;box-sizing:border-box" placeholder="impresa, tecnico, pratica…"></div>
        <div><label style="font-size:12px">Decide</label><select id="dn-dec" style="width:100%">${(R.direttore && !(R.coord || R.segr)
          ? ['presidenza', 'commissione', 'segreteria', 'coordinatore']
          : ['direttore', 'presidenza', 'commissione']).map((k) => `<option value="${k}">${esc(DECISORI[k])}</option>`).join('')}</select></div>
        <div><label style="font-size:12px">Priorità</label><select id="dn-p" style="width:100%" data-aiuto="Il grado di priorità della questione: lo decide chi la apre o la gestisce, mai chi deve decidere."><option value="normale">normale</option><option value="alta">alta</option></select></div>
        <div><label style="font-size:12px">Entro il (solo se c'è un termine vero)</label><input type="date" id="dn-e" style="width:100%;box-sizing:border-box"></div>
        <div><label style="font-size:12px">Collegamento (facoltativo)</label><input id="dn-l" style="width:100%;box-sizing:border-box" placeholder="link alla pratica"></div>
      </div>
      ${R.coord || R.direttore ? '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;margin-top:8px;text-transform:none"><input type="checkbox" id="dn-ris" style="width:auto"> 🔒 Riservata (questione sul personale: la vedono solo Direttore e coordinatore)</label>' : ''}
      <div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="btn-primary btn-sm" id="dn-salva" data-aiuto="Mette la questione nel registro: da oggi conta i giorni di attesa e chi decide la vede nella sua pagina.">Apri la questione</button><button type="button" class="btn-outline btn-sm" id="dn-annulla">Annulla</button></div></div>`;
    $('dn-annulla').addEventListener('click', () => { slot.innerHTML = ''; });
    $('dn-salva').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
      const q = ($('dn-q').value || '').trim();
      if (!q) { avviso('Scrivi la questione.', 'warn'); return; }
      /* la segreteria le riservate non le vede: una riservata non può aspettare la sua decisione */
      if ($('dn-ris') && $('dn-ris').checked && $('dn-dec').value === 'segreteria') { avviso('Una questione riservata non può andare alla segreteria, che non la vede: scegli un altro decisore o togli «Riservata».', 'warn'); return; }
      const riga = { questione: q, dettaglio: ($('dn-d').value || '').trim() || null, riguarda: ($('dn-r').value || '').trim() || null,
        decisore: $('dn-dec').value, priorita: $('dn-p').value, entro_il: $('dn-e').value || null, link: ($('dn-l').value || '').trim() || null,
        riservata: !!($('dn-ris') && $('dn-ris').checked) };
      const { error } = await window.sb.from('s_decisioni').insert(riga);
      if (error) throw new Error(error.message);
      avviso(['segreteria', 'coordinatore', 'presidenza', 'direttore'].includes(riga.decisore) ? 'Questione aperta: da oggi conta i giorni, e chi decide ha ricevuto un avviso.' : 'Questione aperta: da oggi conta i giorni.', 'ok');
      await decisioniBox(host, modo); dopoCambio();
    }));
  }

  async function cronologia(id) {
    const { data, error } = await window.sb.from('s_decisioni_eventi').select('*').eq('decisione_id', id).order('created_at');
    if (error) { avviso('Non sono riuscito a leggere la cronologia: ' + error.message, 'err'); return; }
    finestra('Cronologia della questione n° ' + id, (data || []).map((e) => `<div style="font-size:13px;padding:5px 0;border-bottom:1px solid #f2f2f2;white-space:pre-wrap"><span style="color:#888">${oraIt(e.created_at)}</span> <strong>${esc(EVENTI[e.tipo] || e.tipo)}</strong>${e.autore ? ` <span style="color:#888">(${esc(e.autore)})</span>` : ''}${e.testo ? ' — ' + esc(e.testo) : ''}</div>`).join('') || '<p style="color:#888">Ancora niente.</p>');
  }

  /* dopo una modifica al registro: numeri nel menu e nella Zona Coordinatore */
  function dopoCambio() {
    badge().catch(() => {});
    if (typeof window.aggiornaZonaCoord === 'function' && !S().viewer) window.aggiornaZonaCoord().catch(() => {});
  }

  /* ════════════════════════════════════════════════════════════
     3. LA PAGINA «DIREZIONE» (Direttore) / «PRESIDENZA»
     ════════════════════════════════════════════════════════════ */
  async function carica() {
    const Rv = await ruoli();
    const _come = come();
    // ciò che si MOSTRA: nell'anteprima è il ruolo guardato, altrimenti chi è collegato
    const R = _come ? { direttore: _come === 'direttore', presidenza: _come === 'presidenza', coord: false, segr: false } : Rv;
    const nome = $('dir-nome'); if (nome) nome.textContent = _come ? '(anteprima)' : (S().viewerNome || '');
    // la pagina della Presidenza si chiama Presidenza, come la voce del menu
    const tit = nome && nome.parentNode && nome.parentNode.firstChild;
    if (tit && tit.nodeType === 3) tit.textContent = (R.presidenza && !R.direttore ? '🏛️ Presidenza — ' : '🏛️ Direzione — ');
    const intro = $('dir-intro');
    if (intro) intro.textContent = R.direttore
      ? 'Quello che aspetta te: autorizzazioni dei servizi CPT, preventivi, programmi e piani di asseverazione da approvare, proposte sui cantieri critici e le questioni aperte da coordinatore e segreteria. La mappa e le statistiche sono nelle altre due schede.'
      : R.presidenza
        ? 'Quello che aspetta te: cantieri critici su cui decidere se segnalare agli organi di vigilanza e le questioni aperte da coordinatore e segreteria. La mappa e le statistiche sono nelle altre due schede.'
        : 'Le questioni che coordinatore e segreteria hanno aperto per la Presidenza. La mappa e le statistiche sono nelle altre due schede.';
    const aut = $('dir-autorizzazioni'), cri = $('dir-critici');
    if (R.direttore && typeof window.loadAutorizzazioni === 'function') window.loadAutorizzazioni().catch((e) => console.warn('autorizzazioni:', e));
    else if (aut) aut.innerHTML = '';
    if (R.direttore || R.presidenza) {
      try {
        // nell'anteprima i casi demandati a quel ruolo si leggono dalle tabelle: la funzione del database risponde per chi è collegato
        const critici = _come ? await criticiCome(_come) : ((await inAttesa()).critici || []);
        boxCritici(cri, critici, null, R.presidenza && !R.direttore);
      } catch (e) { boxCritici(cri, [], e.message || String(e), R.presidenza && !R.direttore); }
    } else if (cri) cri.innerHTML = '';
    try { await firmeBox(Rv, _come); } catch (e) { console.warn('da firmare:', e); }
    try { await approvazioniBox(Rv, _come); } catch (e) { console.warn('da approvare:', e); }
    await decisioniBox($('dir-decisioni'), 'direzione');
    materialeBox($('dir-materiale'), R);
    badge().catch(() => {});
  }

  /* (04/11/2026, chiesto dall'utente) Il materiale sui dati dell'esercizio 2025-26 — report, giornale, video,
     racconto, dati per il pubblico e post, statistiche dell'Osservatorio e del modulo Google, slide sulle
     non conformità — sta in una pagina pubblicata fuori dal gestionale, aperta a chi ha il link. Qui solo il
     Direttore ha il collegamento; il materiale lo aggiorna la segreteria, e il collegamento resta lo stesso. */
  const MATERIALE_ES_2526 = 'https://claude.ai/artifact/JUCrwhUiHCBBML4qF8vdYC';
  function materialeBox(host, R) {
    if (!host) return;
    if (!R.direttore) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="card" style="border-left:4px solid #565c66">
      <h3>📊 I dati dell'esercizio 2025-26</h3>
      <p style="font-size:13px;color:#555;margin:0 0 8px;line-height:1.45">Tutto il lavoro sulle 918 visite in una pagina: il report annuale e il giornale da sfogliare, il video e il racconto, i dati e i post per il pubblico, le statistiche dell'Osservatorio e del modulo Google, le slide sulle non conformità voce per voce. Sono bozze, salvo dove è scritto diversamente.</p>
      <a class="btn-primary btn-sm" href="${MATERIALE_ES_2526}" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none" data-aiuto="Apre in una scheda nuova la pagina con tutto il materiale sui dati 2025-26. La vede chiunque abbia il collegamento: non serve entrare con la password.">Apri la pagina dei dati ↗</a>
    </div>`;
  }

  /* ════════════════════════════════════════════════════════════
     3-bis. DA FIRMARE (04/10/2026, chiesto dall'utente)
     Le lettere di incarico — asseverazione e docenza — sono a firma del
     Presidente: la segreteria le manda qui (app segreteria e app
     asseverazione, funzione firma-presidente) e al Presidente arriva la
     mail. Qui legge il PDF e preme «Firmo»: la firma scansionata si
     appone su QUEL PDF, con data, ora e nome; oppure «Rimando» con due
     righe di motivo, che tornano alla segreteria. «Firmo» si accende solo
     dopo aver aperto il documento.
     Firma solo il Presidente (is_presidente): il Vicepresidente non vede
     l'elenco (la tabella non glielo dà). Nell'anteprima «Vedi come…» la
     segreteria vede l'elenco senza i pulsanti, che il server le
     rifiuterebbe.
     ════════════════════════════════════════════════════════════ */
  /* (13/10/2026) Il riquadro vive in firme.js (window.firmeApp), lo stesso per Presidente, Direttore,
     responsabile del progetto formativo e docenti (pagina Formazione); la tabella è `s_firme`. Qui resta
     solo chi lo vede: il Presidente coi pulsanti, la segreteria in anteprima senza. */
  async function firmeBox(R, anteprima) {
    let host = $('dir-firme');
    const vista = $('view-direzione');
    if (!host && vista) {
      host = document.createElement('div'); host.id = 'dir-firme';
      const prima = $('dir-autorizzazioni');
      if (prima && prima.parentNode) prima.parentNode.insertBefore(host, prima.nextSibling); else vista.appendChild(host);
    }
    if (!host) return;
    /* (21/10/2026) anche il Direttore: le lettere di affiancamento dei tecnici nuovi
       sono a sua firma, e la mail di firma-documenti lo manda qui (?vista=direzione) */
    const presidente = !anteprima && (R.presidente || R.direttore);
    const guarda = (anteprima === 'presidenza' || anteprima === 'direttore') && R.segr;
    if (!presidente && !guarda) { host.innerHTML = ''; return; }
    if (!window.firmeApp) {
      host.innerHTML = '<div class="card" style="border-left:4px solid #c0392b"><h3>✍️ Da firmare</h3><p style="font-size:13px;color:#c0392b;margin:0">Il modulo delle firme (firme.js) non si è caricato: ricarica la pagina.</p></div>';
      return;
    }
    await window.firmeApp.box(host, presidente
      ? { mie: true, pulsanti: true, titolo: '✍️ Da firmare', dopo: () => badge().catch(() => {}) }
      : { ruolo: anteprima === 'direttore' ? 'direttore' : 'presidente', mie: false, pulsanti: false, titolo: '✍️ Da firmare' });
  }

  /* ════════════════════════════════════════════════════════════
     3-ter. PREVENTIVI DA APPROVARE (12/10/2026, chiesto dall'utente)
     Dal 14/10/2026 anche PROGRAMMA 5.D.3 e PIANO 5.D.4, che escono anch'essi
     a firma del Direttore: il riquadro si chiama «Documenti da approvare».
     Il preventivo 5.D.2 dell'asseverazione esce a firma del Direttore: la
     segreteria glielo manda dall'app asseverazione (funzione
     approvazione-direttore) e al Direttore arriva la mail. Qui legge la
     BOZZA — senza firma — e preme «Approvo», oppure «Rimando» con due righe
     di nota, che tornano alla segreteria. Solo dopo l'approvazione il
     preventivo prende il numero, il timbro e la firma. «Approvo» si accende
     solo dopo aver aperto la bozza.
     Approva solo il Direttore (is_direttore). Nell'anteprima «Vedi come…»
     la segreteria vede l'elenco senza i pulsanti, che il server le
     rifiuterebbe.
     ════════════════════════════════════════════════════════════ */
  const _lette = new Set();
  const euroIt = (n) => Number(n || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  async function approvazioniBox(R, anteprima) {
    let host = $('dir-approvazioni');
    const vista = $('view-direzione');
    if (!host && vista) {
      host = document.createElement('div'); host.id = 'dir-approvazioni';
      const prima = $('dir-autorizzazioni');
      if (prima && prima.parentNode) prima.parentNode.insertBefore(host, prima.nextSibling); else vista.appendChild(host);
    }
    if (!host) return;
    const direttore = !anteprima && R.direttore;
    const guarda = anteprima === 'direttore' && R.segr;
    if (!direttore && !guarda) { host.innerHTML = ''; return; }
    const sb = window.sb;
    const { data, error } = await sb.from('s_approvazioni_direttore')
      .select('id, titolo, dettaglio, stato, richiesta_il, decisa_il, nota, file_bozza')
      .in('stato', ['in_attesa', 'approvata', 'rimandata']).order('richiesta_il', { ascending: false }).limit(60);
    if (error) {
      host.innerHTML = `<div class="card" style="border-left:4px solid #c0392b"><h3>📑 Documenti da approvare</h3><p style="font-size:13px;color:#c0392b;margin:0">Non sono riuscito a leggere i documenti da approvare: ${esc(error.message)}</p></div>`;
      return;
    }
    const attesa = (data || []).filter((r) => r.stato === 'in_attesa').reverse();
    const recenti = (data || []).filter((r) => r.stato !== 'in_attesa').slice(0, 5);
    const sintesi = (d) => {
      d = d || {};
      const parti = [];
      if (d.giornate != null) parti.push(`${String(d.giornate).replace('.', ',')} giornate`);
      if (d.verifica_prevista) parti.push(`verifica prevista dal ${dIt(d.verifica_prevista)}`);
      if (d.totale != null) parti.push(`totale ${euroIt(d.totale)} + IVA`);
      let h = parti.length ? `<br><span style="font-size:12px;color:#555">${esc(parti.join(' · '))}</span>` : '';
      if (Array.isArray(d.sotto_minimo) && d.sotto_minimo.length) {
        h += `<br><span style="font-size:12px;color:#b35c00">⚠ Sotto il minimo della norma: ${esc(d.sotto_minimo.join(' '))}</span>`;
        if (Array.isArray(d.motivazioni) && d.motivazioni.length) h += `<br><span style="font-size:12px;color:#555">Motivazione: ${esc(d.motivazioni.join(' · '))}</span>`;
      }
      return h;
    };
    const riga = (r) => {
      const g = giorni(r.richiesta_il);
      const letta = _lette.has(r.id);
      return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:9px 0;border-top:1px solid #f0e6dd">
        <span style="font-size:13px;flex:1;min-width:220px"><strong>${esc(r.titolo)}</strong>${sintesi(r.dettaglio)}<br><span style="font-size:11.5px;color:#888">mandato il ${dIt(r.richiesta_il)}${g ? ' · in attesa da ' + g + ' g' : ''}</span></span>
        <button class="btn-secondary btn-sm" type="button" data-appr-leggi="${r.id}" data-aiuto="Apre la bozza del documento in una scheda nuova. Dopo averla letta si accende «Approvo».">📄 Leggi</button>
        ${direttore ? `<button class="btn-primary btn-sm" type="button" data-appr-si="${r.id}" ${letta ? '' : 'disabled title="Prima apri la bozza con «Leggi»"'} data-aiuto="Approvi il documento così com'è: la segreteria può protocollarlo e generarlo con timbro e firma. Se poi cambia, torna da te.">✅ Approvo</button>
        <button class="btn-secondary btn-sm" type="button" data-appr-no="${r.id}" data-aiuto="Non approvi: scrivi in due righe che cosa cambiare, e il documento torna alla segreteria con la tua nota.">↩ Rimando</button>` : ''}
      </div>`;
    };
    const rigaFatta = (r) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:6px 0;border-top:1px solid #f4f4f4;font-size:12px;color:#666">
        <span style="flex:1;min-width:220px">${r.stato === 'approvata' ? '✅' : '↩'} ${esc(r.titolo)} — ${r.stato === 'approvata' ? 'approvato il ' + oraIt(r.decisa_il) : 'rimandato il ' + dIt(r.decisa_il)}${r.nota ? ': «' + esc(r.nota) + '»' : ''}</span>
      </div>`;
    host.innerHTML = `<div class="card" style="border-left:4px solid ${attesa.length ? 'var(--orange,#e7500f)' : '#95C22F'}">
      <h3>📑 Documenti da approvare${attesa.length ? ` — <span style="color:#b35c00">${attesa.length} ${attesa.length === 1 ? 'documento' : 'documenti'}</span>` : ''}</h3>
      ${attesa.length
        ? `<p style="font-size:12.5px;color:#555;margin:0 0 4px">Preventivi, programmi e piani di asseverazione che escono a tua firma. Apri la bozza con «Leggi», poi «Approvo»: solo dopo la segreteria li protocolla e li genera con timbro e firma.${guarda ? ' <em>(anteprima: i pulsanti li vede solo il Direttore)</em>' : ''}</p>${attesa.map(riga).join('')}`
        : '<p style="font-size:13px;color:#555;margin:0">Niente da approvare.</p>'}
      ${recenti.length ? `<div style="font-size:11px;color:#999;margin-top:10px">Ultimi approvati o rimandati:</div>${recenti.map(rigaFatta).join('')}` : ''}
    </div>`;
    const apri = async (percorso) => {
      /* la scheda si apre subito (sul telefono una finestra aperta dopo un'attesa viene bloccata), poi prende l'indirizzo */
      const w = window.open('', '_blank');
      const { data: u, error: e } = await sb.storage.from('approvazioni-direttore').createSignedUrl(percorso, 600);
      if (e || !u?.signedUrl) { if (w) w.close(); avviso('Non riesco ad aprire la bozza: ' + (e?.message || ''), 'err'); return false; }
      if (w) w.location.href = u.signedUrl; else window.location.href = u.signedUrl;
      return true;
    };
    const di = (id) => (data || []).find((r) => r.id === id);
    const chiama = async (corpo) => {
      const { data: out, error: e } = await sb.functions.invoke('approvazione-direttore', { body: corpo });
      if (e || out?.error) {
        let msg = out?.error; try { msg = msg || (await e.context.json()).error; } catch (_x) { /* niente */ }
        return msg || e?.message || 'errore';
      }
      return null;
    };
    host.querySelectorAll('[data-appr-leggi]').forEach((b) => b.addEventListener('click', async () => {
      const r = di(Number(b.dataset.apprLeggi)); if (!r) return;
      if (await apri(r.file_bozza)) {
        _lette.add(r.id);
        const si = host.querySelector(`[data-appr-si="${r.id}"]`);
        if (si) { si.disabled = false; si.removeAttribute('title'); }
      }
    }));
    host.querySelectorAll('[data-appr-si]').forEach((b) => b.addEventListener('click', async () => {
      const r = di(Number(b.dataset.apprSi)); if (!r) return;
      if (!confirm(`Approvo «${r.titolo}»?\n\nLa segreteria potrà protocollarlo e generarlo con il timbro e la tua firma. Se il documento viene cambiato, torna da te.`)) return;
      b.disabled = true; b.textContent = 'Approvo…';
      const err = await chiama({ azione: 'approva', id: r.id });
      if (err) { b.disabled = false; b.textContent = '✅ Approvo'; avviso('Approvazione non riuscita: ' + err, 'err'); return; }
      avviso('Approvato. La segreteria lo protocolla e lo manda all\'impresa.', 'ok');
      approvazioniBox(R, anteprima); badge().catch(() => {});
    }));
    host.querySelectorAll('[data-appr-no]').forEach((b) => b.addEventListener('click', async () => {
      const r = di(Number(b.dataset.apprNo)); if (!r) return;
      const nota = prompt(`Non approvi «${r.titolo}».\n\nScrivi in due righe che cosa va cambiato: lo legge la segreteria.`);
      if (nota === null) return;
      if (nota.trim().length < 3) { avviso('Scrivi che cosa cambiare: torna alla segreteria.', 'err'); return; }
      const err = await chiama({ azione: 'rimanda', id: r.id, nota: nota.trim() });
      if (err) { avviso('Non riuscito: ' + err, 'err'); return; }
      avviso('Rimandato alla segreteria con la tua nota.', 'ok');
      approvazioniBox(R, anteprima); badge().catch(() => {});
    }));
  }

  /* il numero sul pulsante «Direzione»: tutto ciò che aspetta chi è collegato */
  async function badge() {
    const b = $('nav-dir-badge'); if (!b) return;
    const R = await ruoli();
    if (!(R.direttore || R.presidenza)) { b.style.display = 'none'; return; }
    let n = 0;
    try {
      const T = oggi();
      const { data } = await window.sb.from('s_decisioni').select('id,stato,rinviata_al,decisore').in('stato', ['aperta', 'rinviata']);
      n += (data || []).filter((r) => (r.stato === 'aperta' || (r.rinviata_al && r.rinviata_al <= T)) && ((r.decisore === 'direttore' && R.direttore) || (r.decisore === 'presidenza' && R.presidenza))).length;
      if (R.direttore) { const a = await inAttesa(); n += (a.autorizzazioni || []).length + (a.critici || []).length; }
      if (R.direttore) {
        const { count } = await window.sb.from('s_approvazioni_direttore').select('id', { count: 'exact', head: true }).eq('stato', 'in_attesa');
        n += count || 0;
      }
      else if (R.presidenza) { const a = await inAttesa(); n += (a.critici || []).length; }
      if (R.presidente || R.direttore) {
        /* la RLS dà a ciascuno le sole righe di cui è firmatario */
        const { count } = await window.sb.from('s_firme').select('id', { count: 'exact', head: true }).eq('stato', 'in_attesa');
        n += count || 0;
      }
    } catch (e) { console.warn('badge direzione:', e); }
    b.textContent = n; b.style.display = n ? '' : 'none';
  }

  /* il registro nella Zona Coordinatore (coordinatore e segreteria) */
  async function zonaCoord() {
    const host = $('adm-decisioni'); if (!host) return { attesa: 0, daPrendere: 0 };
    const R = await ruoli();
    if (!(R.coord || R.segr)) { host.innerHTML = ''; return { attesa: 0, daPrendere: 0 }; }
    return decisioniBox(host, 'coord');
  }

  /* ════════════════════════════════════════════════════════════
     4. L'OBIETTIVO DI VISITE DELL'ESERCIZIO (regola CEIV)
     ════════════════════════════════════════════════════════════ */
  let _voe = null;
  async function obiettiviLeggi() {
    const { data, error } = await window.sb.from('visite_obiettivo_esercizio').select('*').order('esercizio');
    if (error) throw new Error(error.message);
    _voe = {}; (data || []).forEach((r) => { _voe[r.esercizio] = r; });
    return _voe;
  }

  /* nella scheda Statistiche: fatte / minimo dell'esercizio scelto */
  async function kpiCeiv(esercizio, fatte) {
    const num = $('k-ceivmin'), pct = $('k-ceivmin-pct'); if (!num) return;
    if (!esercizio) { num.textContent = '–'; pct.textContent = 'scegli un esercizio'; return; }
    try {
      if (!_voe) await obiettiviLeggi();
      const r = _voe[esercizio];
      const min = r ? (r.visite_minime_manuali != null ? r.visite_minime_manuali : r.visite_minime) : null;
      if (min == null) { num.textContent = fatte != null ? String(fatte) : '–'; pct.textContent = 'minimo da impostare (segreteria)'; num.style.color = '#888'; return; }
      const p = fatte != null ? Math.round(fatte / min * 100) : null;
      num.textContent = (fatte != null ? fatte : '–') + ' / ' + min;
      num.style.color = p == null ? '#888' : p >= 100 ? '#2d7a06' : p >= 75 ? '#95C22F' : '#b35c00';
      pct.textContent = (p != null ? p + '% del minimo' : '') + (r.contributi_ceiv != null ? ' · ' + Number(r.contributi_ceiv).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }) + ' di contributi' : '');
      if (p != null && p >= 100) festaObiettivo(esercizio, fatte, min);
    } catch (e) { num.textContent = '–'; pct.textContent = 'non sono riuscito a leggere il minimo'; console.warn('kpi ceiv:', e); }
  }

  /* ════════════════════════════════════════════════════════════
     4-bis. LA FESTA DEL TRAGUARDO (26/09/2026, chiesto dall'utente al
     raggiungimento dei 900 verbali dell'esercizio 2025/2026)
     Quando le visite dell'esercizio IN CORSO arrivano al minimo, in cima
     alla scheda Statistiche compare la scritta del traguardo e partono i
     fuochi d'artificio: cinque scoppi nei colori dell'ente, pochi secondi,
     senza bloccare la pagina. A ogni apertura dell'app fino alla fine
     dell'esercizio (l'utente, stesso giorno: «mantieni effetto fino al 1
     ottobre» — prima erano tre volte per dispositivo): dal 1/10 l'esercizio
     in corso cambia e la festa si spegne da sola. Cambiare i filtri non la
     riaccende. Chi ha chiesto al telefono meno animazioni vede solo la
     scritta. Esercizio nuovo = obiettivo nuovo = festa nuova.
     Il sonoro (27/09/2026, chiesto dall'utente): a ogni scoppio un botto e
     uno scoppiettio, generati dal browser (Web Audio, nessun file da
     scaricare), a volume basso. Il suono dura quanto i fuochi e si spegne da
     solo con l'ultimo scoppio: nessun tasto (l'utente, stesso giorno). Il
     browser suona solo dopo che nella pagina si è già toccato qualcosa: se
     le Statistiche sono la prima cosa che si vede, i fuochi partono muti, e
     non è un guasto.
     ════════════════════════════════════════════════════════════ */
  const FESTA_COLORI = ['#e7500f', '#565c66', '#95C22F', '#f4a261', '#c9ccd1'];
  const _festaFatta = {};
  function festaObiettivo(esercizio, fatte, min) {
    const ae = typeof window.annoEdile === 'function' ? window.annoEdile().label : null;
    if (!ae || esercizio !== ae) return;
    const view = $('view-statistiche'); if (!view) return;
    let ban = $('festa-obiettivo');
    if (!ban) {
      ban = document.createElement('div');
      ban.id = 'festa-obiettivo';
      ban.style.cssText = 'display:flex;align-items:center;gap:12px;border:1px solid var(--orange,#e7500f);border-radius:12px;padding:12px 16px;margin:0 0 14px;background:#fff7f2';
      const filtri = $('dash-filtri');
      if (filtri && filtri.parentNode === view) view.insertBefore(ban, filtri); else view.prepend(ban);
    }
    ban.innerHTML = '<span style="font-size:26px" aria-hidden="true">🏆</span><div><div style="font-weight:700;font-size:16px;color:#333">Obiettivo raggiunto: ' + fatte + ' verbali su ' + min + '</div>'
      + '<div style="font-size:13px;color:#666">Esercizio ' + esercizio + ' · Grazie a tutti i tecnici dell\'Area Sicurezza e Salute</div></div>';
    if (_festaFatta[esercizio]) return;
    _festaFatta[esercizio] = true;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    fuochi();
  }
  /* sonoro dei fuochi: acceso di norma, la scelta resta nel browser */
  /* sonoro dei fuochi: un contesto audio per spettacolo, chiuso quando finisce */
  function audioFesta() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    let ac; try { ac = new AC(); } catch (_) { return null; }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  /* rumore bianco che si spegne: filtrato basso è il botto, alto lo scoppiettio */
  function rumore(ac, quando, durata, taglio, volume) {
    const n = Math.max(1, Math.floor(ac.sampleRate * durata));
    const buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = taglio;
    const g = ac.createGain(); g.gain.value = volume;
    src.connect(f); f.connect(g); g.connect(ac.destination);
    src.start(quando);
  }
  function suonoScoppio(ac) {
    if (!ac || ac.state === 'closed') return;   // se il browser lo tiene bloccato, gli scoppi restano in coda muti e si chiude tutto alla fine
    const t0 = ac.currentTime + 0.02;
    rumore(ac, t0, 0.9, 900 + Math.random() * 600, 0.35);
    for (let i = 0; i < 9; i++) rumore(ac, t0 + 0.25 + Math.random() * 0.6, 0.04, 5000, 0.06 + Math.random() * 0.05);
  }
  function fuochi() {
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999';
    document.body.appendChild(cv);
    const W = window.innerWidth, H = window.innerHeight, d = window.devicePixelRatio || 1;
    cv.width = W * d; cv.height = H * d;
    const cx = cv.getContext('2d'); cx.setTransform(d, 0, 0, d, 0, 0);
    let P = [], tm = null, scoppi = 0;
    const ac = audioFesta();
    function scoppio() {
      suonoScoppio(ac);
      const x = W * (0.15 + Math.random() * 0.7), y = H * (0.18 + Math.random() * 0.3);
      for (let i = 0; i < 70; i++) {
        const an = Math.random() * Math.PI * 2, v = 5 * (0.5 + Math.random() * 0.7);
        P.push({ x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
          w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, c: FESTA_COLORI[i % FESTA_COLORI.length], life: 0, max: 160 + Math.random() * 80 });
      }
    }
    function passo() {
      cx.clearRect(0, 0, W, H);
      P = P.filter((p) => p.life < p.max && p.y < H + 20);
      for (const p of P) {
        p.life++; p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.08; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        const s = Math.abs(Math.cos(p.life * 0.1));
        cx.save(); cx.globalAlpha = Math.max(0, 1 - p.life / p.max); cx.translate(p.x, p.y); cx.rotate(p.r);
        cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h * s / 2, p.w, p.h * s + 0.5); cx.restore();
      }
      if (!P.length && scoppi >= 5) { clearInterval(tm); cv.remove(); if (ac) ac.close().catch(() => {}); }
    }
    /* setInterval e non requestAnimationFrame: con la scheda in secondo piano
       rAF si ferma e i pezzi resterebbero sospesi a metà (provato il 26/09) */
    tm = setInterval(passo, 16);
    const t = setInterval(() => { scoppio(); if (++scoppi >= 5) clearInterval(t); }, 300);
    scoppio(); scoppi = 1;
  }

  /* nella Zona Segreteria: i contributi per esercizio */
  async function obiettivi() {
    const host = $('sgr-obiettivi'); if (!host) return;
    const ae = typeof window.annoEdile === 'function' ? window.annoEdile().label : null;
    /* l'esercizio si scrive «2025/2026» (annoEdile): prima si spezzava sul trattino
       e le righe accanto uscivano «NaN-NaN» (26/09/2026). Accanto a quello in corso
       il precedente e il successivo, nella stessa forma. */
    const [a1, a2] = ae ? ae.split(/[\/-]/).map(Number) : [NaN, NaN];
    const eserc = ae && isFinite(a1) && isFinite(a2) ? [`${a1 - 1}/${a2 - 1}`, ae, `${a1 + 1}/${a2 + 1}`] : ae ? [ae] : [];
    let dati = {};
    try { dati = await obiettiviLeggi(); } catch (e) {
      host.innerHTML = `<div class="adm-section"><div class="adm-section-title">🎯 Obiettivo visite dell'esercizio (regola CEIV)</div><p style="font-size:12px;color:#f88">Non sono riuscito a leggere gli obiettivi: ${esc(e.message)}</p></div>`;
      return;
    }
    Object.keys(dati).forEach((k) => { if (!eserc.includes(k)) eserc.push(k); });
    eserc.sort();
    host.innerHTML = `<div class="adm-section">
      <div class="adm-section-title">🎯 Obiettivo visite dell'esercizio (regola CEIV)</div>
      <p style="font-size:12px;color:rgba(255,255,255,.6);margin-bottom:10px">Il numero minimo di visite dell'esercizio (1/10 – 30/9) si calcola sui contributi Cassa Edile: <b>100 visite ogni 50.000 €</b> (quota CPT). Scrivi i contributi e il minimo si calcola da solo; se il CdA fissa un numero diverso, mettilo nella colonna «minimo deciso». Il dato compare nelle Statistiche, anche a Direzione e Consiglio.</p>
      <div style="overflow-x:auto"><table style="font-size:12.5px;border-collapse:collapse;min-width:520px;color:#fff">
        <tr style="text-align:left;color:rgba(255,255,255,.6)"><th style="padding:4px 8px">Esercizio</th><th style="padding:4px 8px">Contributi CEIV (€)</th><th style="padding:4px 8px">Minimo calcolato</th><th style="padding:4px 8px">Minimo deciso dal CdA</th><th style="padding:4px 8px">Note</th><th></th></tr>
        ${eserc.map((e) => { const r = dati[e] || {}; return `<tr data-voe="${esc(e)}">
          <td style="padding:4px 8px;font-weight:600">${esc(e)}${e === ae ? ' <span style="font-size:10px;color:#95C22F">in corso</span>' : ''}</td>
          <td style="padding:4px 8px"><input type="number" step="0.01" min="0" data-c value="${r.contributi_ceiv != null ? r.contributi_ceiv : ''}" style="width:130px;color:#222"></td>
          <td style="padding:4px 8px" data-min>${r.visite_minime != null ? r.visite_minime : '—'}</td>
          <td style="padding:4px 8px"><input type="number" step="1" min="0" data-m value="${r.visite_minime_manuali != null ? r.visite_minime_manuali : ''}" style="width:90px;color:#222"></td>
          <td style="padding:4px 8px"><input data-n value="${esc(r.note || '')}" style="width:180px;color:#222"></td>
          <td style="padding:4px 8px"><button type="button" class="btn-primary btn-sm" data-salva data-aiuto="Salva i contributi dell'esercizio: il minimo di visite si ricalcola da solo e compare nelle Statistiche di tutti.">Salva</button></td></tr>`; }).join('')}
      </table></div></div>`;
    host.querySelectorAll('tr[data-voe]').forEach((tr) => {
      const c = tr.querySelector('[data-c]');
      c.addEventListener('input', () => { const v = parseFloat(c.value); tr.querySelector('[data-min]').textContent = isFinite(v) ? Math.floor(v / 50000 * 100) : '—'; });
      tr.querySelector('[data-salva]').addEventListener('click', (ev) => con(ev.currentTarget, async () => {
        const v = c.value === '' ? null : parseFloat(c.value);
        const m = tr.querySelector('[data-m]').value; const n = tr.querySelector('[data-n]').value.trim();
        const { error } = await window.sb.from('visite_obiettivo_esercizio').upsert({ esercizio: tr.dataset.voe, contributi_ceiv: v, visite_minime_manuali: m === '' ? null : parseInt(m, 10), note: n || null }, { onConflict: 'esercizio' });
        if (error) throw new Error(error.message);
        _voe = null; avviso('Obiettivo salvato per ' + tr.dataset.voe + '.', 'ok'); obiettivi();
      }));
    });
  }

  /* sul telefono la pagina si allargava (25/09/2026, visto dal Direttore): i testi
     delle questioni portano nomi di file lunghi senza spazi, che non vanno a capo e
     spingono la riga oltre lo schermo. Qui si spezzano, e i riquadri non escono. */
  (function stileDirezione() {
    const st = document.createElement('style');
    st.textContent = '#view-direzione,#adm-decisioni{max-width:100%;overflow-x:hidden}'
      + '#dir-autorizzazioni,#dir-approvazioni,#dir-critici,#dir-decisioni,#adm-decisioni,#dir-finestra{overflow-wrap:anywhere;word-break:break-word}'
      + '#dir-decisioni .card>div,#adm-decisioni .card>div,#dir-critici .card>div{max-width:100%}'
      + '#dir-decisioni [style*="flex:1"],#adm-decisioni [style*="flex:1"],#dir-critici [style*="flex:1"]{min-width:0!important}'
      + '#dir-decisioni details,#adm-decisioni details{max-width:100%;overflow:hidden}'
      /* l'elenco che si apre (26/09/2026) */
      + '.dq-voce{border-top:1px solid #f0e6dd;padding:9px 6px 9px 10px;border-left:4px solid transparent;cursor:pointer}'
      + '.dq-voce.dq-alta-b{border-left-color:#c0392b}.dq-voce.dq-aperta{background:#fffaf6}'
      + '.dq-riga1{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}'
      + '.dq-titolo{font-size:14.5px;font-weight:600;line-height:1.3;color:#222;flex:1;min-width:0}'
      + '.dq-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
      + '.dq-freccia{color:#999;font-size:12px;flex-shrink:0;margin-top:2px;transition:transform .15s}.dq-aperta .dq-freccia{transform:rotate(180deg)}'
      + '.dq-meta{font-size:12px;color:#888;margin-top:3px}.dq-meta2{font-size:11.5px;color:#888;margin-top:6px}'
      + '.dq-chip{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;padding:1px 6px;border-radius:5px}'
      + '.dq-alta{background:#fdeaea;color:#c0392b}.dq-auto{background:#fdf0e7;color:#b35c00}'
      + '.dq-dett{margin-top:8px;cursor:default}.dq-riass{font-size:13px;color:#555;line-height:1.45;white-space:pre-wrap}'
      + '.dq-azioni{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}'
      + '.dq-menu{display:flex;flex-direction:column;gap:2px;margin-top:6px;padding:6px;border:1px solid #f0e6dd;border-radius:8px;background:#fff}'
      + '.dq-menu button{text-align:left;background:none;border:0;padding:7px 8px;font-size:13.5px;color:#222;border-radius:6px;cursor:pointer}.dq-menu button:hover{background:#fff3ec}'
      + '.dq-c,.dq-intest{display:none}'
      + '.dq-filtri{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 6px}'
      + '.dq-filtro{border:1px solid #d6dade;background:#fff;border-radius:16px;padding:3px 11px;font-size:12.5px;color:#444;cursor:pointer}'
      + '.dq-filtro b{margin-left:3px}.dq-filtro.on{background:#565c66;border-color:#565c66;color:#fff}'
      + '.dq-pallino{display:inline-block;width:9px;height:9px;border-radius:50%;background:#dfe2e6}.dq-pallino.on{background:#c0392b}'
      + '@media (min-width:1100px){'
      + '.dq-intest,.dq-riga1{display:grid;grid-template-columns:14px 44px minmax(0,1fr) 170px 76px 150px 14px;gap:12px;align-items:center}'
      + '.dq-intest{padding:7px 10px 7px 14px;border-top:1px solid #f0e6dd;background:#fafbfc;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#777;font-weight:600}'
      + '.dq-intest span[data-ordq]{cursor:pointer;user-select:none}.dq-intest span[data-ordq]:hover,.dq-intest span.on{color:#e7500f}'
      + '.dq-c{display:block;font-size:12.5px;color:#666;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      + '.dq-c-n{color:#999}.dq-c-g{text-align:right}'
      + '.dq-voce{padding:8px 10px}.dq-voce.dq-alta-b{border-left-color:#c0392b}'
      + '.dq-voce:hover{background:#fff7f2}'
      + '.dq-titolo{font-size:13.5px}.dq-clamp{-webkit-line-clamp:1}'
      + '.dq-meta{display:none}.dq-freccia{margin-top:0}'
      + '.dq-dett{margin:8px 0 4px 70px;max-width:980px}'
      + '}'
      + '@media (prefers-reduced-motion:reduce){.dq-freccia{transition:none}}';
    document.head.appendChild(st);
  })();

  window.direzione = { carica, badge, zonaCoord, decisioniBox, obiettivi, kpiCeiv, apriCritico, criticiDemandati };
})();
