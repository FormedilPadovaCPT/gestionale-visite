/* ============================================================
   RIEPILOGO MENSILE DEI VERBALI DA SISTEMARE
   (20/09/2026, chiesto dall'utente)

   È la versione buona dell'idea di agosto, precisata dall'utente
   il 20/09/2026: serve a vedere **l'aderenza dei verbali alle
   procedure dell'ufficio**, non a valutare i tecnici.

   ⚠️ L'UNITÀ DI ANALISI È IL VERBALE, NON LA PERSONA. Il riquadro
   elenca i verbali che hanno qualcosa da sistemare, uno per riga;
   NON conta, non somma e non ordina per tecnico, e non produce
   punteggi né classifiche. Il nome del tecnico compare accanto al
   verbale solo perché è a lui che si chiede: toglierlo renderebbe
   l'elenco inutilizzabile, aggregarlo lo trasformerebbe in una
   valutazione delle prestazioni (Allegato III punto 4 del
   Reg. UE 2024/1689), che l'ente ha deciso di non fare.
   Chi aggiunge qui un totale per tecnico cambia la natura
   giuridica dello strumento: non si fa.

   ⚠️ NIENTE INTELLIGENZA ARTIFICIALE, e nessuna logica nuova:
   riusa la STESSA funzione `ControlloVerbale.analizza()` che
   avvisa il tecnico quando salva un verbale come definitivo
   (controllo-verbale.js, 17/09/2026). Una seconda copia dei
   controlli in SQL sarebbe divergere dalla prima al primo
   cambiamento — è la ragione per cui questo modulo gira nel
   browser e non nel database.

   Quindi il riepilogo dice le stesse cose che il tecnico ha
   visto al salvataggio, e che può aver scelto di salvare comunque:
   qui l'ufficio le ritrova insieme.
   (03/12/2026, punto B4 del controllo di coerenza) Con gli stessi
   dati: le figure del verbale (controllo 8) e gli altri verbali
   dello stesso cantiere e giorno letti dal database, anche fuori
   dal mese o dalla fattura e anche col tecnico come secondo
   (controllo 4). Resta fuori il controllo 7, committente del
   verbale diverso da quello della scheda del cantiere: al
   salvataggio non è un avviso ma una domanda esplicita che
   aggiorna la scheda, e qui segnalerebbe i verbali vecchi la cui
   scheda è cambiata dopo.

   Sta nella ZONA COORDINATORE, sotto i cantieri critici; lo
   vedono il coordinatore e la segreteria — lo dice il database
   con is_coordinatore()/is_segreteria(), non un elenco di
   indirizzi.

   ⚠️ MISURATO SUI VERBALI VERI PRIMA DI ATTIVARLO (20/09/2026),
   come si era fatto per il controllo al salvataggio: su giugno-
   agosto 2026 segnala **2 verbali su 69, 2 su 99 e 0 su 10**, cioè
   il 2-3%. Un elenco corto e azionabile: se segnalasse metà dei
   verbali nessuno lo guarderebbe.
   La prima stesura invece ne segnalava QUASI TUTTI (67 su 69), per
   un difetto di questo adattatore e non dei controlli: leggeva la
   persona presente solo da ppre_nome/ppre_cog, che sono valorizzati
   nei verbali compilati nell'app (8 su 178), mentre quelli importati
   dal modulo Google hanno il solo `nom_ppre` (178 su 178). Corretto
   qui sotto. Chi aggiunge un controllo nuovo rifà la misura.

   Script classico come cantieri-critici-coord.js: usa window.sb,
   window.S, window.toast. `riepiloga()` è pura e si prova con
   node (test/riepilogo-verbali).
   ============================================================ */

(function (radice) {
  const haDom = typeof document !== 'undefined';
  const $ = (id) => (haDom ? document.getElementById(id) : null);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const dIt = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
  const oggiIt = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  const avviso = (m, t) => (radice.toast ? radice.toast(m, t) : (haDom ? alert(m) : console.log(m)));

  /* ---------- la parte pura, provabile senza browser ----------
     visite: righe di `visite` (già senza le eliminate)
     righeChk: righe di `visite_checklist` (visita_id, codice, valore, nota)
     descrizioni: codice → descrizione, da `checklist_voci`
     analizza: la funzione di controllo-verbale.js (iniettata, così il test la vede)
  */
  /* altre (facoltativo): gli altri verbali dello stesso cantiere e giorno letti dal database (completa) */
  function riepiloga(visite, righeChk, descrizioni, analizza, oggi, altre) {
    const perVisita = new Map();
    for (const r of righeChk || []) {
      if (!perVisita.has(r.visita_id)) perVisita.set(r.visita_id, { checklist: {}, noteChk: {} });
      const v = perVisita.get(r.visita_id);
      if (r.valore) v.checklist[r.codice] = r.valore;
      if (r.nota) v.noteChk[r.codice] = r.nota;
    }

    /* due verbali lo stesso giorno sullo stesso cantiere: dal lotto e dagli altri verbali letti dal database,
       con la stessa regola del salvataggio (ControlloVerbale.stessoGiorno: conta anche il secondo tecnico) */
    const tutti = new Map();
    for (const x of [...(visite || []), ...(altre || [])]) if (x && x.visita_id && !x.elimina) tutti.set(x.visita_id, x);
    const vicini = (v) => [...tutti.values()]
      .filter((x) => x.visita_id !== v.visita_id
        && x.cantiere_id && x.cantiere_id === v.cantiere_id
        && String(x.data_visita || '').slice(0, 10) === String(v.data_visita || '').slice(0, 10))
      .map((x) => ({
        nr_verbale: x.nr_verbale,
        stessaImpresa: !!(x.impresa_id && x.impresa_id === v.impresa_id),
        stessoTecnico: !v.tecnico_id || x.tecnico_id === v.tecnico_id || x.tecnico2_id === v.tecnico_id,
      }));
    /* le figure come le passa il salvataggio (index.html, saveVisita): titolo, nome e cognome separati */
    const figure = (v) => ['rl', 'csp', 'cse', 'comm', 'ppre']
      .map((k) => ({ ruolo: k, titolo: v[k + '_titolo'] || '', nome: v[k + '_nome'] || '', cog: v[k + '_cog'] || '' }));

    const esito = [];
    for (const v of visite || []) {
      const chk = perVisita.get(v.visita_id) || { checklist: {}, noteChk: {} };
      let avvisi = [];
      try {
        avvisi = analizza({
          checklist: chk.checklist,
          noteChk: chk.noteChk,
          descrizioni: descrizioni || {},
          ossTec: v.oss_tec,
          noteLav: v.note_lav,
          dataVisita: v.data_visita,
          oraDa: v.ora_visita,
          oraA: v.ora_fine,
          dataRitorno: v.data_ritorno,
          accCant: v.acc_cant,
          /* (03/12/2026) dal 1° ottobre la regola dei ritorni si legge sulla VISITA DEL CICLO, come fa il verbale
             quando si salva (index.html, ControlloVerbale.verifica). Senza, il riepilogo giudicava sull'accesso e
             segnalava «ritorno non dovuto» su 1ª visite del ciclo con IPC basso, dove il ritorno a 22 giorni è
             previsto: cinque verbali di Caon fermavano la fattura per niente. «Autorizzata» (4ª-5ª visita con IPC
             medio) la dice il database: ha scritto i giorni di rientro del ciclo. */
          cicloVisita: v.ciclo_visita != null ? v.ciclo_visita : null,
          cicloAutorizzata: v.ciclo_visita != null && v.ciclo_rientro_giorni != null,
          /* i verbali compilati nell'app hanno nome e cognome separati; quelli importati
             dal modulo Google hanno il solo `nom_ppre` (178 su 178 fra giugno e agosto 2026).
             Senza questo ripiego il riepilogo segnalerebbe quasi ogni verbale storico. */
          ppreNome: [v.ppre_nome, v.ppre_cog].map((x) => (x || '').trim()).filter(Boolean).join(' ')
            || String(v.nom_ppre || '').trim(),
          ppreQual: v.qual_ppre,
          oggi,
          stessoGiorno: vicini(v),
          figure: figure(v),
        }) || [];
      } catch (e) {
        avvisi = [{ chi: 'errore', testo: 'Non sono riuscito a controllare questo verbale: ' + (e && e.message ? e.message : e) }];
      }
      /* (03/11/2026) la visita fuori procedura NON approvata entra fra i verbali da sistemare (decisione del 13/10):
         prima di pagarla il Coordinatore la fa passare o la segnala al tecnico. Quella ancora da decidere la ferma
         il database (fattura_questioni_aperte). */
      if (v.fp_tipo && v.fp_esito === 'non_approvata') {
        avvisi.push({ chi: 'fuori_procedura', testo: 'Visita fuori procedura non approvata dal Coordinatore: decidere se farla passare in pagamento o segnalarla al tecnico' });
      }
      if (avvisi.length) esito.push({ visita: v, avvisi });
    }
    /* ordinati per verbale, non per tecnico */
    esito.sort((a, b) => String(a.visita.nr_verbale || '').localeCompare(String(b.visita.nr_verbale || ''), 'it', { numeric: true }));
    return { esaminati: (visite || []).length, daSistemare: esito };
  }

  /* ---------- da qui in giù serve il browser ---------- */

  let abilitato = null;
  async function possoVedere() {
    if (abilitato !== null) return abilitato;
    try {
      const [c, s] = await Promise.all([radice.sb.rpc('is_coordinatore'), radice.sb.rpc('is_segreteria')]);
      abilitato = !!(c.data || s.data);
    } catch (e) { abilitato = false; }
    return abilitato;
  }

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  /* il mese che si guarda per primo è quello CHIUSO: il riepilogo si legge a mese finito */
  function mesePredefinito() {
    const o = new Date(oggiIt() + 'T12:00:00');
    o.setDate(1); o.setMonth(o.getMonth() - 1);
    return o.toISOString().slice(0, 7);
  }

  const primoGiorno = (ym) => ym + '-01';
  function ultimoGiorno(ym) {
    const [a, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  }

  async function leggi(ym) {
    const da = primoGiorno(ym), a = ultimoGiorno(ym);
    const { data: visite, error } = await radice.sb.from('visite')
      .select(CAMPI)
      .gte('data_visita', da).lte('data_visita', a).limit(2000);
    if (error) throw error;
    return completa((visite || []).filter((v) => !v.elimina));
  }

  /* (03/12/2026, punto B4) gli altri verbali dello stesso cantiere e giorno, come li cerca il salvataggio:
     anche quelli fuori dal mese o dalla fattura. Un errore si dice, non si tace. */
  async function altriStessoGiorno(vive) {
    const coppie = new Set(vive.filter((v) => v.cantiere_id && v.data_visita)
      .map((v) => v.cantiere_id + '|' + String(v.data_visita).slice(0, 10)));
    if (!coppie.size) return [];
    const cantieri = [...new Set([...coppie].map((k) => k.split('|')[0]))];
    const giorni = [...coppie].map((k) => k.split('|')[1]).sort();
    const altre = [];
    for (let i = 0; i < cantieri.length; i += 100) {
      const { data, error } = await radice.sb.from('visite')
        .select('visita_id, nr_verbale, cantiere_id, data_visita, impresa_id, tecnico_id, tecnico2_id, elimina')
        .in('cantiere_id', cantieri.slice(i, i + 100)).eq('elimina', 0)
        .gte('data_visita', giorni[0]).lte('data_visita', giorni[giorni.length - 1]).limit(5000);
      if (error) throw error;
      altre.push(...(data || []).filter((x) => coppie.has(x.cantiere_id + '|' + String(x.data_visita).slice(0, 10))));
    }
    return altre;
  }

  const CAMPI = 'visita_id, nr_verbale, data_visita, ora_visita, ora_fine, data_ritorno, acc_cant, ipc, oss_tec, note_lav, ppre_nome, ppre_cog, nom_ppre, qual_ppre, cantiere_id, impresa_id, tecnico_id, elimina, stato, fp_tipo, fp_esito, ciclo_visita, ciclo_rientro_giorni, updated_at, tecnico2_id, '
    + 'rl_titolo, rl_nome, rl_cog, csp_titolo, csp_nome, csp_cog, cse_titolo, cse_nome, cse_cog, '
    + 'comm_titolo, comm_nome, comm_cog, ppre_titolo';

  /* (20/10/2026) gli stessi controlli su un elenco di verbali, non su un mese: li usa la Zona
     Coordinatore prima di approvare una fattura (questioni-verbali.js, controllaFattura) */
  async function analizzaVisite(ids) {
    const unici = [...new Set((ids || []).filter(Boolean))];
    const visite = [];
    for (let i = 0; i < unici.length; i += 100) {
      const { data, error } = await radice.sb.from('visite').select(CAMPI).in('visita_id', unici.slice(i, i + 100));
      if (error) throw error;
      visite.push(...(data || []));
    }
    const dati = await completa(visite.filter((v) => !v.elimina));
    const analizza = radice.ControlloVerbale && radice.ControlloVerbale.analizza;
    if (!analizza) throw new Error('manca il modulo dei controlli (controllo-verbale.js)');
    const r = riepiloga(dati.visite, dati.righeChk, dati.descrizioni, analizza, oggiIt(), dati.altre);
    /* (03/12/2026) quali verbali sono stati guardati davvero: serve a registrarne l'esito, anche vuoto */
    r.esaminatiIds = dati.visite.map((v) => v.visita_id);
    return r;
  }

  async function completa(vive) {
    if (!vive.length) return { visite: [], righeChk: [], descrizioni: {}, altre: [] };

    const ids = vive.map((v) => v.visita_id);
    const righeChk = [];
    /* Supabase dà al massimo 1.000 righe per lettura, e una visita ha fino a ~300 righe di checklist:
       spezzare le visite a gruppi non basta, ogni gruppo va letto a blocchi (23/09/2026). */
    for (let i = 0; i < ids.length; i += 50) {
      for (let da = 0; ; da += 1000) {
        const { data, error: e2 } = await radice.sb.from('visite_checklist')
          .select('visita_id, codice, valore, nota').in('visita_id', ids.slice(i, i + 50))
          .order('id').range(da, da + 999);
        if (e2) throw e2;
        righeChk.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
    }
    const { data: voci } = await radice.sb.from('checklist_voci').select('codice, descrizione').limit(2000);
    const descrizioni = Object.fromEntries((voci || []).map((v) => [v.codice, v.descrizione]));
    const altre = await altriStessoGiorno(vive);
    return { visite: vive, righeChk, descrizioni, altre };
  }

  /* in `tecnici` le colonne sono tecnico_cognome / tecnico_nome, non cognome / nome.
     Se la lettura fallisce NON si tace: senza il nome l'elenco resta usabile, ma
     chi guarda deve sapere che manca (19/09/2026: un errore ingoiato faceva
     scrivere «nessuno» dove la ricerca era semplicemente fallita). */
  async function nomiTecnici(ids) {
    const unici = [...new Set(ids.filter(Boolean))];
    if (!unici.length) return { nomi: {}, propri: {}, errore: null };
    try {
      const { data, error } = await radice.sb.from('tecnici')
        .select('tecnico_id, tecnico_cognome, tecnico_nome').in('tecnico_id', unici);
      if (error) throw error;
      return { nomi: Object.fromEntries((data || []).map((t) => [t.tecnico_id, [t.tecnico_cognome, t.tecnico_nome].filter(Boolean).join(' ')])),
        propri: Object.fromEntries((data || []).map((t) => [t.tecnico_id, t.tecnico_nome || ''])), errore: null };
    } catch (e) { return { nomi: {}, propri: {}, errore: e.message || String(e) }; }
  }

  async function mostra(ym) {
    const corpo = $('rv-corpo');
    if (!corpo) return;
    corpo.innerHTML = '<p style="font-size:12px;color:#666">Controllo i verbali del mese&hellip;</p>';
    let dati;
    try {
      dati = await leggi(ym);
    } catch (e) {
      corpo.innerHTML = `<p style="font-size:12px;color:#c0392b">Non sono riuscito a leggere i verbali: ${esc(e.message || e)}. Riprova.</p>`;
      return;
    }
    if (!dati.visite.length) {
      corpo.innerHTML = '<p style="font-size:12px;color:#666">Nessun verbale con data in questo mese.</p>';
      return;
    }
    const analizza = radice.ControlloVerbale && radice.ControlloVerbale.analizza;
    if (!analizza) {
      corpo.innerHTML = '<p style="font-size:12px;color:#c0392b">Manca il modulo dei controlli (controllo-verbale.js): senza quello il riepilogo direbbe che va tutto bene senza aver controllato niente.</p>';
      return;
    }
    const r = riepiloga(dati.visite, dati.righeChk, dati.descrizioni, analizza, oggiIt(), dati.altre);

    /* (20/10/2026) che cosa ne ha fatto il Coordinatore (questioni-verbali.js). Anche i verbali con una
       segnalazione ancora aperta che il controllo non segnala più (corretti nel frattempo) restano in
       elenco: aperti e invisibili bloccherebbero il pagamento senza che nessuno li veda. */
    const QV = radice.QuestioniVerbali;
    let perVisita = {}, erroreQ = null, puoDecidere = false;
    if (QV) {
      try {
        const [qq, aperte, c] = await Promise.all([
          QV.leggi(r.daSistemare.map((x) => x.visita.visita_id)),
          QV.aperteDelMese(primoGiorno(ym), ultimoGiorno(ym)),
          QV.possoDecidere(),
        ]);
        perVisita = QV.ultimePerVisita([...qq, ...aperte]);
        puoDecidere = c;
        const gia = new Set(r.daSistemare.map((x) => x.visita.visita_id));
        for (const q of aperte) {
          if (gia.has(q.visita_id)) continue;
          const v = dati.visite.find((x) => x.visita_id === q.visita_id);
          if (v) { r.daSistemare.push({ visita: v, avvisi: [{ chi: 'questione', testo: 'Il controllo non segnala più niente su questo verbale: se è sistemato, chiudi la segnalazione come risolta.' }] }); gia.add(q.visita_id); }
        }
        r.daSistemare.sort((a, b) => String(a.visita.nr_verbale || '').localeCompare(String(b.visita.nr_verbale || ''), 'it', { numeric: true }));
      } catch (e) { erroreQ = e.message || String(e); }
    }
    righeCorrenti = r.daSistemare; meseCorrente = ym;
    const { nomi, propri, errore: erroreNomi } = await nomiTecnici(r.daSistemare.map((x) => x.visita.tecnico_id));
    for (const x of r.daSistemare) x.nome = propri[x.visita.tecnico_id] || '';

    if (!r.daSistemare.length) {
      corpo.innerHTML = `<p style="font-size:13px;color:#27ae60">Tutti i <strong>${r.esaminati}</strong> verbali del mese sono a posto rispetto ai controlli.</p>`;
      return;
    }
    corpo.innerHTML = `
      <p style="font-size:13px;margin:0 0 8px"><strong>${r.daSistemare.length}</strong> verbali su <strong>${r.esaminati}</strong> hanno qualcosa da sistemare.</p>
      ${r.daSistemare.map(({ visita: v, avvisi }) => `
        <div style="padding:8px 0;border-top:1px solid #eee">
          <div style="font-size:13px"><strong>${esc(v.nr_verbale || '(senza numero)')}</strong>
            <span style="color:#888">&mdash; ${dIt(v.data_visita)}${v.ipc ? ' &middot; IPC ' + esc(v.ipc) : ''}${nomi[v.tecnico_id] ? ' &middot; ' + esc(nomi[v.tecnico_id]) : ''}</span></div>
          <ul style="margin:4px 0 0 18px;padding:0;font-size:12px;color:#555">
            ${avvisi.map((a) => `<li style="margin:2px 0">${esc(a.testo)}</li>`).join('')}
          </ul>
          ${QV && !erroreQ ? QV.htmlRiga({ visita: v, avvisi }, perVisita[v.visita_id], puoDecidere) : ''}
        </div>`).join('')}
      ${erroreQ ? `<p style="font-size:11px;color:#c0392b;margin:8px 0 0">Non sono riuscito a leggere le segnalazioni ai tecnici (${esc(erroreQ)}): ricarica prima di decidere.</p>` : ''}
      ${erroreNomi ? `<p style="font-size:11px;color:#c0392b;margin:8px 0 0">Non sono riuscito a leggere i nomi dei tecnici (${esc(erroreNomi)}): l'elenco dei verbali è completo lo stesso.</p>` : ''}
      <p style="font-size:11px;color:#888;margin:10px 0 0">Sono gli stessi avvisi che il tecnico ha visto salvando il verbale e che può aver scelto di salvare comunque. L'elenco è per verbale: non si contano né si confrontano i tecnici.</p>`;
  }

  /* i pulsanti delle righe (questioni-verbali.js): dopo ogni decisione si ridisegna il mese */
  let righeCorrenti = [], meseCorrente = null;
  if (haDom) {
    document.addEventListener('click', async (e) => {
      const QV = radice.QuestioniVerbali;
      const el = e.target.closest('[data-vq-segnala],[data-vq-passa],[data-vq-risolta]');
      if (!el || !QV || !el.closest('#dash-riepilogo-verbali')) return;
      const vid = el.dataset.vqSegnala || el.dataset.vqPassa || el.dataset.vqRisolta;
      const riga = righeCorrenti.find((x) => x.visita.visita_id === vid);
      if (!riga) return;
      let fatto = false;
      try {
        if (el.dataset.vqSegnala) fatto = await QV.segnala(riga);
        else if (el.dataset.vqPassa) fatto = await QV.passa(riga);
        else {
          const q = QV.ultimePerVisita(await QV.leggi([vid]))[vid];
          if (q) fatto = await QV.risolta(q);
        }
      } catch (err) { avviso('Non riuscito: ' + (err.message || err), 'err'); }
      if (fatto && meseCorrente) mostra(meseCorrente);
    });
  }

  async function monta() {
    const box = $('dash-riepilogo-verbali');
    if (!box || !radice.sb || !radice.S?.user) return;
    if (!(await possoVedere())) { box.style.display = 'none'; return; }

    const ym = mesePredefinito();
    const opzioni = [];
    const o = new Date(oggiIt() + 'T12:00:00'); o.setDate(1);
    for (let i = 0; i < 14; i++) {
      const v = o.toISOString().slice(0, 7);
      opzioni.push(`<option value="${v}"${v === ym ? ' selected' : ''}>${MESI[o.getMonth()]} ${o.getFullYear()}</option>`);
      o.setMonth(o.getMonth() - 1);
    }
    box.innerHTML = `<div class="card" style="border-left:4px solid #2980b9">
      <h3>&#128203; Verbali da sistemare <span style="font-weight:400;color:#888;font-size:13px">&mdash; riepilogo del mese</span></h3>
      <p style="font-size:12px;color:#666;margin:4px 0 8px">Aderenza dei verbali alle procedure dell'ufficio: completezza, coerenza della check-list, rientri nei termini Formedil. <strong>Un elenco di verbali, non di persone.</strong></p>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <select id="rv-mese" style="font-size:13px;padding:4px 6px">${opzioni.join('')}</select>
        <button type="button" id="rv-vai" class="btn-secondary" style="font-size:13px">Controlla</button>
      </div>
      <div id="rv-corpo"></div>
    </div>`;
    box.style.display = '';
    $('rv-vai').onclick = () => mostra($('rv-mese').value);
    $('rv-mese').onchange = () => mostra($('rv-mese').value);
    mostra(ym);
  }

  /* la Zona Coordinatore ha fondo scuro e testo chiaro: dentro il riquadro bianco
     il testo deve tornare scuro, come per dash-fatture e dash-critici */
  if (haDom) {
    const st = document.createElement('style');
    st.textContent = '#view-admin #dash-riepilogo-verbali .card{color:#222;text-align:left}';
    document.head.appendChild(st);
  }

  /* si aggancia al giro che riempie la Zona Coordinatore, senza toccare
     l'altro modulo: questo script è caricato dopo, quindi la funzione c'è già */
  if (haDom) {
    const prima = radice.aggiornaZonaCoord;
    radice.aggiornaZonaCoord = async function () {
      const r = await Promise.allSettled([
        typeof prima === 'function' ? prima.apply(this, arguments) : Promise.resolve(),
        monta(),
      ]);
      const ko = r.find((x) => x.status === 'rejected');
      if (ko) console.warn('zona coordinatore:', ko.reason);
    };
  }

  const api = { riepiloga, monta, mesePredefinito, ultimoGiorno, analizzaVisite };
  radice.RiepilogoVerbali = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
