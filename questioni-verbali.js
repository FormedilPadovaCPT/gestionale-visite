/* ============================================================
   QUESTIONI SUI VERBALI — dal riepilogo al tecnico, fino alla
   risoluzione (20/10/2026, chiesto dall'utente).

   Il riepilogo «Verbali da sistemare» (riepilogo-verbali.js) elenca i
   verbali che il controllo al salvataggio segnala. Qui la parte che
   mancava: che cosa ne fa il Coordinatore.
     · «✔ Fai passare»      per le cose da poco: la riga si chiude subito.
     · «📨 Segnala al tecnico» apre il messaggio già scritto (verbale,
       data, che cosa dice il controllo), che il Coordinatore corregge e
       manda; se il verbale va corretto, con la spunta torna fra le
       bozze del tecnico. Il tecnico riceve la notifica e trova la
       segnalazione nella pagina Oggi (riquadro qui sotto).
     · il tecnico risponde «🛠 Sistemo» oppure «💬 Va bene così, perché…».
     · il Coordinatore chiude: «✅ Risolta» o «✔ Fai passare».
   Il messaggio lo scrive e lo manda una persona: non è una mail
   automatica (la mail resta facoltativa, dalla posta di chi scrive).

   (20/10/2026 sera, deciso dall'utente) Le stesse decisioni le prende
   anche la SEGRETERIA, nello stesso elenco: il Coordinatore vede tutto,
   e ogni riga dice chi ha segnalato e chi ha chiuso.

   ⚠️ NIENTE PAGAMENTO CON UNA QUESTIONE APERTA: lo impedisce il
   database (trigger su s_fatture_tecnici, 2026_10_20_questioni_verbali.sql).
   In più, prima di approvare una fattura, la Zona Coordinatore
   controlla che su ogni verbale segnalato dal controllo ci sia una
   decisione (controllaFattura): quel controllo gira solo qui, perché
   i controlli dei verbali stanno nel browser (controllo-verbale.js).
   Dal 03/12/2026 controllaFattura ne scrive l'esito nel database
   (visite_controllo_esiti), e la stessa funzione la usa l'app
   segreteria aprendo una fattura: un verbale segnalato e mai deciso
   ferma la fattura anche lì, perché dal 02/12 approva la segreteria.

   ⚠️ L'UNITÀ È IL VERBALE, NON LA PERSONA: niente conteggi, totali o
   confronti per tecnico (sigla VAL; AI Act, Allegato III punto 4).

   Script classico: usa window.sb, window.S, window.toast.
   Le funzioni pure (testoProposto, stato, nonDecisi) si provano con
   node (test/questioni-verbali.test.cjs).
   ============================================================ */

(function (radice) {
  const haDom = typeof document !== 'undefined';
  const $ = (id) => (haDom ? document.getElementById(id) : null);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dIt = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
  const avviso = (m, t, ms) => (radice.toast ? radice.toast(m, t, ms) : (haDom ? alert(m) : console.log(m)));
  const APERTE = ['segnalata', 'risposta'];
  const OGGETTO = 'FORMEDIL Padova -AREA SICUREZZA E SALUTE- ';

  /* ---------- la parte pura ---------- */

  /* il messaggio proposto al tecnico: il Coordinatore lo corregge prima di mandarlo */
  function testoProposto({ nome, nr, data, avvisi }) {
    const righe = (avvisi || []).map((a) => '- ' + (a.testo || a)).join('\n');
    return `Ciao${nome ? ' ' + nome : ''},\n`
      + `sul verbale ${nr || '(senza numero)'}${data ? ' del ' + dIt(data) : ''} il controllo dell'ufficio segnala:\n`
      + `${righe}\n\n`
      + 'Puoi sistemarlo? Se secondo te va bene così, rispondimi dall\'app spiegando il perché.';
  }

  /* lo stato di un verbale rispetto alle questioni: l'ultima riga decide */
  function stato(q) {
    if (!q) return { codice: 'nessuna', aperta: false, testo: '' };
    const da = (x) => (x ? ` (${x})` : '');
    if (q.esito === 'segnalata') return { codice: 'segnalata', aperta: true, testo: `Segnalato al tecnico il ${dIt(q.aperta_il)}${da(q.aperta_da)}${q.riaperto ? ', verbale rimesso fra le sue bozze' : ''}: attende la risposta.` };
    if (q.esito === 'risposta') return { codice: 'risposta', aperta: true,
      testo: `Il tecnico ha risposto il ${dIt(q.risposta_il)}: ${q.risposta_tipo === 'sistemo' ? '«Sistemo»' : '«Va bene così»'}${q.risposta ? ' — ' + q.risposta : ''}. Segnalato${da(q.aperta_da)}: manca la decisione.` };
    if (q.esito === 'risolta') return { codice: 'risolta', aperta: false, testo: `Risolto il ${dIt(q.chiusa_il)}${da(q.chiusa_da)}${q.nota_chiusura && q.nota_chiusura !== 'Risolta' ? ' — ' + q.nota_chiusura : ''}.` };
    if (q.esito === 'passata') return { codice: 'passata', aperta: false, testo: `Fatto passare il ${dIt(q.chiusa_il)}${da(q.chiusa_da)}${q.nota_chiusura && !/^Fatt[oa] passare( dal Coordinatore)?$/.test(q.nota_chiusura) ? ' — ' + q.nota_chiusura : ''}.` };
    return { codice: q.esito || '?', aperta: false, testo: '' };
  }

  /* l'ultima questione di ogni verbale (le righe arrivano in ordine qualsiasi) */
  function ultimePerVisita(righe) {
    const m = {};
    for (const q of righe || []) {
      const p = m[q.visita_id];
      if (!p || Number(q.id) > Number(p.id)) m[q.visita_id] = q;
    }
    return m;
  }

  /* (03/12/2026, punto B3) una decisione chiusa («fatto passare», «risolta») copre il verbale com'era:
     se il verbale è stato modificato dopo la chiusura, va deciso di nuovo. Stesso criterio del database
     (visite_pendenze_aperte, updated_at del verbale contro chiusa_il della questione). */
  function decisioneSuperata(q, visita) {
    if (!q || APERTE.includes(q.esito) || !q.chiusa_il || !visita || !visita.updated_at) return false;
    return new Date(visita.updated_at).getTime() > new Date(q.chiusa_il).getTime();
  }

  /* i verbali segnalati dal controllo su cui il Coordinatore non ha ancora deciso niente,
     o su cui la decisione è superata da una modifica del verbale */
  function nonDecisi(daSistemare, perVisita) {
    return (daSistemare || []).filter((x) => {
      const q = (perVisita || {})[x.visita.visita_id];
      return !q || decisioneSuperata(q, x.visita);
    });
  }

  /* (03/12/2026) l'esito del controllo da scrivere nel database (visite_controllo_esiti): una riga
     per ogni verbale guardato, anche senza avvisi. Il verbale che il controllo non è riuscito a
     guardare (avviso «errore») NON si registra: così resta «non controllato» e il database
     rifiuta l'approvazione, invece di trattarlo come un verbale da decidere. */
  function esitiDaRegistrare(r) {
    const avvisiDi = {};
    for (const x of (r && r.daSistemare) || []) avvisiDi[x.visita.visita_id] = x.avvisi || [];
    return ((r && r.esaminatiIds) || [])
      .filter((id) => !(avvisiDi[id] || []).some((a) => a.chi === 'errore'))
      .map((id) => ({ visita_id: id, avvisi: (avvisiDi[id] || []).map((a) => ({ chi: a.chi || '', testo: a.testo || '' })) }));
  }

  /* (04/12/2026, controllo di coerenza, sezione C) perché il controllo non è riuscito a guardare un verbale:
     il testo dell'avviso «errore», per verbale. Serve a dire PERCHÉ la fattura è ferma: prima il database la
     rifiutava («verbale non controllato») mentre la segreteria vedeva «Approva» acceso e la Zona nessuna fattura ferma. */
  function motiviNonGuardati(r) {
    const out = {};
    for (const x of (r && r.daSistemare) || []) {
      const e = (x.avvisi || []).find((a) => a.chi === 'errore');
      if (e && x.visita) out[x.visita.visita_id] = e.testo || 'il controllo non è riuscito a guardarlo';
    }
    return out;
  }

  /* i verbali che il database considera non controllati (fattura_verbali_da_controllare, lo stesso criterio
     del trigger che rifiuta l'approvazione), col motivo quando il controllo l'ha detto */
  function conMotivo(righe, motivi) {
    return (righe || []).map((v) => ({ visita_id: v.visita_id, nr_verbale: v.nr_verbale || '',
      motivo: (motivi || {})[v.visita_id] || 'nessun controllo registrato dopo l\'ultima modifica del verbale' }));
  }

  /* ---------- da qui in giù serve il browser ---------- */

  /* decidono il Coordinatore e la segreteria (20/10/2026 sera); il database lo ricontrolla */
  let puo = null;
  async function possoDecidere() {
    if (puo !== null) return puo;
    try {
      const [c, s] = await Promise.all([radice.sb.rpc('is_coordinatore'), radice.sb.rpc('is_segreteria')]);
      puo = !!(c.data || s.data);
    } catch (e) { puo = false; }
    return puo;
  }

  async function leggi(ids) {
    const unici = [...new Set((ids || []).filter(Boolean))];
    const tutte = [];
    for (let i = 0; i < unici.length; i += 100) {
      const { data, error } = await radice.sb.from('visite_questioni')
        .select('id, visita_id, nr_verbale, tecnico_id, esito, problemi, messaggio, riaperto, risposta_tipo, risposta, risposta_il, aperta_da, aperta_il, chiusa_da, chiusa_il, nota_chiusura')
        .in('visita_id', unici.slice(i, i + 100));
      if (error) throw error;
      tutte.push(...(data || []));
    }
    return tutte;
  }

  /* le questioni ancora aperte dei verbali di un mese, anche se il controllo non li segnala più
     (corretti dopo la segnalazione): senza, resterebbero aperte e invisibili, e la fattura bloccata */
  async function aperteDelMese(da, a) {
    const { data, error } = await radice.sb.from('visite_questioni')
      .select('id, visita_id, nr_verbale, tecnico_id, esito, problemi, messaggio, riaperto, risposta_tipo, risposta, risposta_il, aperta_da, aperta_il, chiusa_da, chiusa_il, nota_chiusura, visite!inner(data_visita)')
      .in('esito', APERTE).gte('visite.data_visita', da).lte('visite.data_visita', a);
    if (error) throw error;
    return data || [];
  }

  /* ── la finestra del messaggio ── */
  function finestra({ titolo, testo, definitivo, conRiapri }) {
    return new Promise((fatto) => {
      const fondo = document.createElement('div');
      fondo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
      fondo.innerHTML = `<div style="background:#fff;color:#222;border-radius:10px;max-width:560px;width:100%;padding:16px;box-shadow:0 8px 30px rgba(0,0,0,.25);text-align:left">
        <h3 style="margin:0 0 8px;font-size:16px">${esc(titolo)}</h3>
        <textarea id="vq-testo" rows="9" style="width:100%;box-sizing:border-box;font:inherit;font-size:13px;padding:8px;border:1px solid #ccc;border-radius:6px">${esc(testo)}</textarea>
        ${conRiapri ? `<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:8px 0 0;${definitivo ? '' : 'color:#999'}">
          <input type="checkbox" id="vq-riapri" ${definitivo ? '' : 'disabled'} style="margin-top:3px">
          <span>Il verbale va corretto: <strong>rimettilo fra le bozze del tecnico</strong>. Finché non lo richiude esce da statistiche e Osservatorio${definitivo ? '' : ' (è già in bozza)'}.</span></label>` : ''}
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
          <button type="button" class="btn-outline btn-sm" id="vq-annulla">Annulla</button>
          <button type="button" class="btn-primary btn-sm" id="vq-ok">${conRiapri ? '&#128232; Invia al tecnico' : 'Conferma'}</button>
        </div></div>`;
      document.body.appendChild(fondo);
      const chiudi = (v) => { fondo.remove(); fatto(v); };
      fondo.querySelector('#vq-annulla').onclick = () => chiudi(null);
      fondo.querySelector('#vq-ok').onclick = () => chiudi({ testo: fondo.querySelector('#vq-testo').value, riapri: !!(fondo.querySelector('#vq-riapri') || {}).checked });
      fondo.querySelector('#vq-testo').focus();
    });
  }

  /* ── il Coordinatore segnala ── */
  async function segnala(riga) {
    const { visita: v, avvisi, nome } = riga;
    const scelta = await finestra({
      titolo: `Segnala al tecnico il verbale ${v.nr_verbale || ''}`,
      testo: testoProposto({ nome, nr: v.nr_verbale, data: v.data_visita, avvisi }),
      definitivo: v.stato === 'definitivo', conRiapri: true,
    });
    if (!scelta) return false;
    if (scelta.testo.trim().length < 5) { avviso('Scrivi al tecnico che cosa va sistemato.', 'warn'); return false; }
    const { data, error } = await radice.sb.rpc('vq_segnala', {
      p_visita_id: v.visita_id, p_problemi: (avvisi || []).map((a) => a.testo).join('\n'),
      p_messaggio: scelta.testo.trim(), p_riapri: scelta.riapri,
    });
    if (error || !data || !data.ok) { avviso('Non segnalato: ' + (error ? error.message : 'risposta inattesa'), 'err', 8000); return false; }
    avviso(`Segnalato al tecnico${data.riaperto ? ', verbale rimesso fra le sue bozze' : ''}${data.notifica ? '' : ' (non ha un indirizzo: avvisalo tu)'}.`, 'ok', 6000);
    /* la mail resta facoltativa e parte dalla posta del Coordinatore: l'app la prepara soltanto */
    if (data.email_tecnico && confirm('Vuoi mandargli lo stesso messaggio anche per mail, dalla tua posta?\n(Lo trova comunque nell\'app, con la notifica sul telefono se l\'ha attivata.)')) {
      const ogg = `${OGGETTO}Verbale ${v.nr_verbale || ''} da sistemare`;
      location.href = `mailto:${encodeURIComponent(data.email_tecnico)}?subject=${encodeURIComponent(ogg)}&body=${encodeURIComponent(scelta.testo.trim())}`;
    }
    return true;
  }

  /* ── il Coordinatore fa passare (prima o dopo aver segnalato) ── */
  async function passa(riga) {
    const { visita: v, avvisi } = riga;
    const nota = prompt(`Fai passare il verbale ${v.nr_verbale || ''} così com'è?\n\nNon parte niente al tecnico e il verbale non blocca più il pagamento. Resta scritto chi l'ha fatto passare.\nSe vuoi, scrivi due parole sul perché (facoltativo):`, '');
    if (nota === null) return false;
    const { error } = await radice.sb.rpc('vq_passa', { p_visita_id: v.visita_id, p_problemi: (avvisi || []).map((a) => a.testo).join('\n'), p_nota: nota.trim() || null });
    if (error) { avviso('Non riuscito: ' + error.message, 'err', 8000); return false; }
    avviso('Fatto passare.', 'ok');
    return true;
  }

  async function risolta(q) {
    const nota = prompt(`Il verbale ${q.nr_verbale || ''} è sistemato?\n\nLa segnalazione si chiude come risolta. Una nota, se serve (facoltativa):`, '');
    if (nota === null) return false;
    const { error } = await radice.sb.rpc('vq_chiudi', { p_id: q.id, p_esito: 'risolta', p_nota: nota.trim() || null });
    if (error) { avviso('Non riuscito: ' + error.message, 'err', 8000); return false; }
    avviso('Segnalazione chiusa come risolta.', 'ok');
    return true;
  }

  /* i pulsanti e lo stato di una riga del riepilogo (li disegna riepilogo-verbali.js) */
  function htmlRiga(riga, q, puoDecidere) {
    const superata = decisioneSuperata(q, riga.visita);
    const st = superata
      ? { codice: 'nessuna', aperta: true, testo: `${stato(q).testo} Il verbale è stato modificato dopo: va deciso di nuovo.` }
      : stato(q);
    const colore = st.aperta ? '#b35c00' : '#2d7a06';
    const k = esc(riga.visita.visita_id);
    const testo = st.testo ? `<div style="font-size:12px;color:${colore};margin:4px 0 0">${st.aperta ? '&#9203;' : '&#9989;'} ${esc(st.testo)}</div>` : '';
    if (!puoDecidere) return testo;
    let bottoni = '';
    if (st.codice === 'nessuna') {
      bottoni = `<button type="button" class="btn-primary btn-sm" data-vq-segnala="${k}">&#128232; Segnala al tecnico</button>
        <button type="button" class="btn-outline btn-sm" data-vq-passa="${k}">&#10004; Fai passare</button>`;
    } else if (st.aperta) {
      bottoni = `<button type="button" class="btn-primary btn-sm" data-vq-risolta="${k}">&#9989; Risolta</button>
        <button type="button" class="btn-outline btn-sm" data-vq-passa="${k}">&#10004; Fai passare</button>`;
    } else {
      bottoni = `<button type="button" class="btn-outline btn-sm" data-vq-segnala="${k}">&#128232; Segnala di nuovo</button>`;
    }
    return testo + `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${bottoni}</div>`;
  }

  /* ── prima di approvare una fattura ── */
  /* (03/12/2026) e ne scrive l'esito nel database, perché dal 02/12 approva la segreteria:
     visite_pendenze_aperte conta il verbale segnalato e mai deciso, e il trigger rifiuta
     l'approvazione se un verbale non ha un controllo più recente della sua ultima modifica.
     Se la scrittura fallisce si dice: niente «a posto» senza esito registrato. */
  async function controllaFattura(fatturaId, origine) {
    const { data: pp, error } = await radice.sb.from('s_prestazioni').select('visita_id').eq('fattura_id', fatturaId);
    if (error) throw error;
    const ids = (pp || []).map((p) => p.visita_id).filter(Boolean);
    if (!ids.length) return { nonDecisi: [], aperte: [], daControllare: [] };
    if (!radice.RiepilogoVerbali || !radice.RiepilogoVerbali.analizzaVisite) throw new Error('manca il modulo del riepilogo dei verbali');
    const r = await radice.RiepilogoVerbali.analizzaVisite(ids);
    const esiti = esitiDaRegistrare(r);
    if (esiti.length) {
      const versione = radice.ControlloVerbale && radice.ControlloVerbale.VERSIONE;
      const { error: eReg } = await radice.sb.rpc('visite_controllo_registra', { p_esiti: esiti, p_origine: origine || 'gestionale', p_versione: versione || null });
      if (eReg) throw new Error('non sono riuscito a registrare l\'esito del controllo: ' + (eReg.message || eReg));
    }
    const tutte = await leggi(ids);
    const perVisita = ultimePerVisita(tutte);
    /* (04/12/2026) che cosa resta senza controllo: lo dice il database, con lo stesso criterio del trigger */
    const { data: dc, error: eDc } = await radice.sb.rpc('fattura_verbali_da_controllare', { p_fattura: fatturaId });
    if (eDc) throw new Error('non sono riuscito a leggere quali verbali restano da controllare: ' + (eDc.message || eDc));
    return {
      nonDecisi: nonDecisi(r.daSistemare, perVisita),
      aperte: tutte.filter((q) => APERTE.includes(q.esito)),
      daControllare: conMotivo(dc, motiviNonGuardati(r)),
    };
  }

  /* ── le fatture ferme: una sola lista per il riquadro della Zona e per il numero di Oggi ── */
  /* (04/12/2026, controllo di coerenza, sezione C) prima il numero di Oggi contava con fattura_questioni_aperte
     senza eseguire il controllo e con .limit(40) senza ordine, il riquadro della Zona eseguiva il controllo e
     ordinava per numero: i due numeri potevano non coincidere. Ora tutti e due chiamano questa funzione.
     Una fattura è ferma se il database trova un verbale che la blocca, se il controllo non è riuscito a girare
     o se resta un verbale che il controllo non è riuscito a guardare: in tutti e tre i casi non si approva.
     Due chiamate insieme (Oggi e la Zona) fanno un giro solo. */
  const STATI_DA_APPROVARE = ['ricevuta', 'verificata', 'standby'];
  let giroFatture = null;
  function fattureFerme(origine) {
    if (giroFatture) return giroFatture;
    giroFatture = (async () => {
      const sb = radice.sb;
      const { data, error } = await sb.from('s_fatture_tecnici')
        .select('id,tecnico_nome,numero,data_fattura,importo,stato,standby_motivo')
        .in('stato', STATI_DA_APPROVARE).order('id', { ascending: false }).limit(40);
      if (error) throw Object.assign(new Error(error.message), { cosa: 'le fatture dei tecnici' });
      const righe = data || [];
      const blocchi = {}, nonControllate = {}, daControllare = {};
      /* prima il controllo, una fattura alla volta per non caricare il database */
      for (const f of righe) {
        try {
          const c = await controllaFattura(f.id, origine);
          if (c.daControllare && c.daControllare.length) daControllare[f.id] = c.daControllare;
        } catch (e) { nonControllate[f.id] = (e && e.message) || String(e); }
      }
      if (righe.length) {
        const { data: bb, error: eb } = await sb.rpc('fattura_questioni_aperte', { p_fatture: righe.map((f) => f.id) });
        if (eb) throw Object.assign(new Error(eb.message), { cosa: 'i verbali che fermano le fatture' });
        (bb || []).forEach((b) => (blocchi[b.fattura_id] = blocchi[b.fattura_id] || []).push(b));
      }
      const ferme = righe.filter((f) => (blocchi[f.id] || []).length || nonControllate[f.id] || daControllare[f.id]);
      return { righe, blocchi, nonControllate, daControllare, ferme };
    })();
    giroFatture.then(() => { giroFatture = null; }, () => { giroFatture = null; });
    return giroFatture;
  }

  /* ── il riquadro del tecnico, nella pagina Oggi ── */
  let mie = [];
  async function boxTecnico() {
    const box = $('dash-questioni');
    const tec = radice.S && radice.S.tecnico;
    if (!box || !radice.sb || !tec || !tec.tecnico_id) { if (box) box.style.display = 'none'; return; }
    const { data, error } = await radice.sb.from('visite_questioni')
      .select('id, visita_id, nr_verbale, esito, messaggio, riaperto, risposta_tipo, risposta, risposta_il, aperta_il')
      .eq('tecnico_id', tec.tecnico_id).in('esito', APERTE).order('aperta_il', { ascending: false }).limit(30);
    if (error) {
      box.innerHTML = `<div class="card" style="border-left:4px solid #c0392b"><h3>&#128203; Verbali da sistemare</h3><p style="font-size:12px;color:#c0392b;margin:4px 0">Non sono riuscito a leggere le segnalazioni dell'ufficio: ${esc(error.message)}</p></div>`;
      box.style.display = ''; return;
    }
    mie = data || [];
    if (!mie.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card" style="border-left:4px solid #2980b9">
      <h3>&#128203; Verbali da sistemare <span style="color:#2980b9">&mdash; ${mie.length}</span></h3>
      <p style="font-size:12px;color:#666;margin:4px 0 6px">Il Coordinatore o la segreteria ti chiedono di guardare questi verbali. Rispondi qui: <strong>Sistemo</strong>, oppure <strong>Va bene così</strong> con il perché. Finché la segnalazione è aperta il verbale non va in pagamento.</p>
      ${mie.map((q) => `<div style="padding:8px 0;border-top:1px solid #eee">
        <div style="font-size:13px"><strong>${esc(q.nr_verbale || '')}</strong> <span style="color:#888">&mdash; segnalato il ${dIt(q.aperta_il)}${q.riaperto ? ' &middot; <b style="color:#b35c00">è fra le tue bozze: correggilo e richiudilo</b>' : ''}</span></div>
        <div style="font-size:12px;color:#333;white-space:pre-wrap;background:#f6f8fb;border-radius:6px;padding:6px 8px;margin:4px 0">${esc(q.messaggio || '')}</div>
        ${q.esito === 'risposta'
          ? `<div style="font-size:12px;color:#2d7a06">Hai risposto il ${dIt(q.risposta_il)}: ${q.risposta_tipo === 'sistemo' ? '«Sistemo»' : '«Va bene così»'}${q.risposta ? ' — ' + esc(q.risposta) : ''}. Ora decide chi ti ha scritto.</div>`
          : `<div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn-primary btn-sm" data-vq-sistemo="${q.id}">&#128736; Sistemo</button>
             <button type="button" class="btn-outline btn-sm" data-vq-vabene="${q.id}">&#128172; Va bene così</button></div>`}
      </div>`).join('')}
    </div>`;
    box.style.display = '';
  }

  async function rispondi(id, tipo) {
    const q = mie.find((x) => x.id === id);
    let testo = null;
    if (tipo === 'va_bene') {
      testo = prompt(`Verbale ${q ? q.nr_verbale : ''}\n\nPerché va bene così? Chi ti ha scritto lo legge per decidere:`, '');
      if (testo === null) return;
      if (testo.trim().length < 5) { avviso('Scrivi il perché: è quello che legge chi ti ha scritto.', 'warn'); return; }
    } else {
      testo = prompt(`Verbale ${q ? q.nr_verbale : ''}\n\nSistemi tu. Vuoi aggiungere una nota per chi ti ha scritto? (facoltativa)${q && q.riaperto ? '\nRicordati di correggere il verbale fra le bozze e di richiuderlo con «Definitivo».' : ''}`, '');
      if (testo === null) return;
    }
    const { error } = await radice.sb.rpc('vq_rispondi', { p_id: id, p_tipo: tipo, p_testo: (testo || '').trim() || null });
    if (error) { avviso('Risposta non inviata: ' + error.message, 'err', 8000); return; }
    avviso('Risposta inviata: la vedono il Coordinatore e chi ti ha scritto.', 'ok');
    boxTecnico().catch(() => {});
  }

  if (haDom) {
    document.addEventListener('click', (e) => {
      const s = e.target.closest('[data-vq-sistemo]');
      if (s) { rispondi(Number(s.dataset.vqSistemo), 'sistemo'); return; }
      const b = e.target.closest('[data-vq-vabene]');
      if (b) rispondi(Number(b.dataset.vqVabene), 'va_bene');
    });
  }

  const api = { testoProposto, stato, ultimePerVisita, decisioneSuperata, nonDecisi, esitiDaRegistrare, motiviNonGuardati, conMotivo, leggi, aperteDelMese, possoDecidere, segnala, passa, risolta, htmlRiga, controllaFattura, fattureFerme, boxTecnico, APERTE };
  radice.QuestioniVerbali = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
