/* ============================================================
   STATISTICHE «PER LA COMMISSIONE» — Gestionale Visite
   (20/10/2026, chiesto dall'utente dopo la seduta della Commissione
   Salute e Sicurezza del 20/10)

   Una sottopagina delle 📊 Statistiche: si apre col pulsante
   «🏛️ Per la Commissione» nella fila dei gruppi di grafici (veste-v2.js,
   pilloleStatistiche). Riprende, sul periodo scelto, le sei sezioni del
   documento 2_AREE/Commissione_Sicurezza/materiale_riunioni/
   2026_10_20_REL_Commissione-Sicurezza_statistiche-richieste.

   - I numeri li calcola il database: dash_commissione(p_da, p_a), solo
     totali. Qui si disegnano e basta.
   - Conta SOLO il filtro Esercizio (data della visita): tecnico, tipo di
     visita e IPC non si applicano. Nessun dato per tecnico: la scheda la
     vedono anche Direttore e consiglieri.
   - Imprese sospese: solo i conteggi, mai l'elenco.
   - Se la lettura non riesce si scrive «non sono riuscito a leggere»,
     mai zero.
   - Gruppi piccoli: sotto SOGLIA_PICCOLO visite la percentuale non
     compare («pochi dati»); sotto SOGLIA_POCHE compare con ⚠.
   - Le aree del territorio stanno nel database (aree_territorio,
     aree_territorio_comuni), non qui.
   - (sera del 20/10/2026, chiesto dall'utente: «le sezioni possono
     prendere meno spazio ed essere più leggibili») sezioni in riquadri
     su due colonne, tabelle strette con barrette per le percentuali,
     legenda in una riga; le sospese passano a sezione 5, il territorio,
     che è la tabella più larga, chiude a tutta larghezza.
   - (22/12/2026, chiesto dalla segreteria) sezione 3 «Cantieri per importo lavori, opera e
     committente», coi nomi degli enti pubblici; dei privati solo i totali.
     Dopo la riunione del Vicepresidente col Coordinatore: accanto ai cantieri i LAVORI (i lotti della
     stessa opera contano una volta) e, per ogni ente, importo e opera dei suoi cantieri.
   ============================================================ */
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SOGLIA_PICCOLO = 10;
  const SOGLIA_POCHE = 30;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => String(+n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  /* percentuale con una cifra decimale e la virgola; null se il denominatore è zero */
  function quota(n, d) {
    if (!d) return null;
    return String(Math.round((+n || 0) / d * 1000) / 10).replace('.', ',').replace(/^(\d+)$/, '$1,0') + '%';
  }
  /* la cella di una percentuale: regola dei gruppi piccoli e una barretta che si legge a colpo d'occhio
     (tipo '' = non conformità, arancio; 'r' = rischio, grigio scuro; 'q' = quota, grigio chiaro) */
  function perc(n, d, tipo) {
    if (!d) return '<span class="com-vuoto">—</span>';
    if (d < SOGLIA_PICCOLO) return '<span class="com-piccolo" title="Meno di ' + SOGLIA_PICCOLO + ' visite: la percentuale non si calcola">pochi dati</span>';
    const w = Math.max(0, Math.min(100, Math.round((+n || 0) / d * 100)));
    return '<span class="com-p' + (tipo ? ' com-p-' + tipo : '') + '"><i><b style="width:' + w + '%"></b></i>' + quota(n, d) + '</span>'
      + (d < SOGLIA_POCHE ? ' <span class="com-poche" title="Meno di ' + SOGLIA_POCHE + ' visite: leggere con prudenza">⚠</span>' : '');
  }
  /* il periodo dall'esercizio della pagina: «2025/2026» → 01/10/2025-30/09/2026; vuoto = tutto lo storico */
  function periodo(fE) {
    const y = +String(fE || '').slice(0, 4);
    if (!y) return { da: null, a: null, nome: 'tutto lo storico' };
    return { da: y + '-10-01', a: (y + 1) + '-09-30', nome: "l'esercizio " + y + '/' + (y + 1) + ' (1 ottobre ' + y + ' – 30 settembre ' + (y + 1) + ')' };
  }

  const RUOLI = { 'affidataria ed esecutrice': 'Affidataria ed esecutrice', esecutrice: 'Esecutrice', subappaltatrice: 'Subappaltatrice', affidataria: 'Affidataria (non esegue)', 'lavoratore autonomo': 'Lavoratore autonomo', 'non indicato': 'Ruolo non indicato' };
  const maiusc = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const somma = (righe, campo) => righe.reduce((t, r) => t + (+r[campo] || 0), 0);

  function tabella(intest, righe) {
    return '<div class="com-tab-box"><table class="com-tab"><thead><tr>' + intest.map((h, i) => '<th' + (i ? ' class="n"' : '') + '>' + h + '</th>').join('') + '</tr></thead><tbody>'
      + righe.map((r) => '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '>' + r.celle.map((c, i) => '<td' + (i ? ' class="n"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  /* una sezione: riquadro con numero, titolo, contenuto e una nota breve in fondo; «largo» = a tutta larghezza */
  const sezione = (n, titolo, corpo, nota, largo) => '<section class="com-sez' + (largo ? ' com-largo' : '') + '"><h4><span>' + n + '</span>' + titolo + '</h4>'
    + corpo + (nota ? '<p class="com-nota">' + nota + '</p>' : '') + '</section>';

  /* ── 22/12/2026, chiesto dalla segreteria: cantieri per importo lavori, opera e committente ──
     Importo, opera e committente sono quelli della scheda del cantiere; ogni lotto è un cantiere.
     Degli enti pubblici si dice il nome, dei committenti privati mai: il database non lo manda.
     Lavoro = l'opera a cui il lotto appartiene (stesso codice CNCE o stesso cantiere d'origine; le tre
     tratte del tram stanno nella tabella cantieri_opera). Se «lavori» non arriva, la colonna non si mostra. */
  const FASCE = { 1: 'fino a 250.000 €', 2: '250.001 – 500.000 €', 3: '500.001 – 1.000.000 €', 4: '1.000.001 – 1.500.000 €', 5: '1.500.001 – 2.500.000 €', 6: '2.500.001 – 3.500.000 €', 7: '3.500.001 – 5.000.000 €', 8: '5.000.001 – 10.000.000 €', 9: '10.000.001 – 15.000.000 €', 10: 'oltre 15.000.000 €' };
  const OPERE = { 1: 'industriale', 2: 'civile', 3: 'commerciale', 4: 'ospedaliera', 5: 'stradale', 6: 'rurale', 7: 'funeraria', 8: 'scolastica', 9: 'ferroviaria', 10: 'marittima', 11: 'fluviale', 12: 'sportiva', 13: 'carceraria', 14: 'campi eolici', 15: 'fotovoltaica', 16: 'altro' };
  /* «1 stradale, 8 stradali»: civile → civili, scolastica → scolastiche, sportiva → sportive */
  const opera = (k, n) => k === 'altro' ? 'di altro tipo' : n === 1 || k === 'campi eolici' || k === 'non indicata' ? k : k.replace(/ca$/, 'che').replace(/a$/, 'e').replace(/le$/, 'li');
  const ENTI_IN_VISTA = 10;
  /* «COMUNE DI SAN GIORGIO DELLE PERTICHE» → «Comune di San Giorgio delle Pertiche»; la forma giuridica non serve */
  function nomeEnte(n) {
    n = String(n || '').trim().replace(/\s*\b(S\.?P\.?A\.?|S\.?R\.?L\.?)(?=\s|$)/gi, '').trim();
    if (/^acegas/i.test(n)) return 'AcegasApsAmga';
    if (n !== n.toUpperCase()) return n;
    const piccole = ['di', 'del', 'della', 'delle', 'dei', 'degli', 'in', 'sul', 'per'];
    return n.toLowerCase().replace(/[^\s"'(-]+/g, (w, i) => (i && piccole.includes(w)) ? w : /^(aps|ap|rfi|anas|craup)$/.test(w) || /^([a-z]\.)+$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))
      .replace(/Universita'/, 'Università');
  }
  function sezioneImporti(d) {
    const titolo = 'Cantieri per importo lavori, opera e committente';
    if (!Array.isArray(d.importi) || !Array.isArray(d.enti)) return sezione(3, titolo, '<p class="com-errore">⚠ Non sono riuscito a leggere importi, opere ed enti: questi dati non sono arrivati dal database.</p>', '', true);
    const imp = d.importi, enti = d.enti;
    const di = (f, c) => imp.filter((r) => (f === undefined || (r.imp == null ? null : +r.imp) === f) && (!c || r.ct === c));
    const max = Math.max(1, ...Object.keys(FASCE).concat([null]).map((f) => ['pubblico', 'privato'].map((c) => somma(di(f === null ? null : +f, c), 'cantieri'))).flat());
    const opere = (righe) => {
      const m = {}; righe.forEach((r) => { const k = OPERE[r.ope] || 'non indicata'; m[k] = (m[k] || 0) + (+r.cantieri || 0); });
      const l = Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it'));
      return l.length ? l.map(([k, n], i) => (i ? '' : '<b>') + num(n) + ' ' + esc(opera(k, n)) + (i ? '' : '</b>')).join(', ') : '—';
    };
    const barra = (n, tipo) => '<div class="com-b' + (tipo ? ' com-b-' + tipo : '') + '"><i style="width:' + (n ? Math.max(1.5, Math.round(n / max * 1000) / 10) : 0) + '%"></i><span>' + num(n) + '</span></div>';
    const fasce = Object.keys(FASCE).map(Number).concat([null]).map((f) => ({ f, nome: f === null ? 'Importo non indicato' : FASCE[f], pub: di(f, 'pubblico'), pri: di(f, 'privato'), nn: di(f, 'non_indicato') }))
      .filter((x) => x.pub.length || x.pri.length);
    const lav = Array.isArray(d.lavori) ? d.lavori : null;
    const quanti = (f, c) => somma(lav.filter((r) => (f === undefined || (r.imp == null ? null : +r.imp) === f) && (!c || r.ct === c)), 'lavori');
    const cp = somma(di(undefined, 'pubblico'), 'cantieri'), cr = somma(di(undefined, 'privato'), 'cantieri'), cn = somma(di(undefined, 'non_indicato'), 'cantieri');
    const vp = somma(di(undefined, 'pubblico'), 'visite'), vr = somma(di(undefined, 'privato'), 'visite');
    const T = cp + cr + cn;
    let h = '<p class="com-riass"><b>' + num(T) + '</b> cantieri visitati: <span class="com-q com-q-pub"></span><b>' + num(cp) + ' pubblici</b> (' + (quota(cp, T) || '—') + ', ' + num(vp) + ' visite) e <span class="com-q com-q-pri"></span><b>' + num(cr) + ' privati</b> (' + (quota(cr, T) || '—') + ', ' + num(vr) + ' visite)' + (cn ? ', ' + num(cn) + ' con committente non indicato' : '') + '.'
      + (lav ? ' Contando una volta sola i lotti della stessa opera, i <b>lavori sono ' + num(quanti()) + '</b>: ' + num(quanti(undefined, 'pubblico')) + ' pubblici e ' + num(quanti(undefined, 'privato')) + ' privati.' : '') + '</p>';
    const cellaLav = (f) => lav ? '<td class="com-lav" data-t="Lavori"><b>' + num(quanti(f)) + '</b> <span class="com-desc">(' + num(quanti(f, 'pubblico')) + ' pubblici, ' + num(quanti(f, 'privato')) + ' privati)</span></td>' : '';
    h += '<div class="com-tab-box"><table class="com-tab com-imp"><thead><tr><th>Importo lavori</th><th>Cantieri</th>' + (lav ? '<th>Lavori</th>' : '') + '<th>Opere dei pubblici</th><th>Opere dei privati</th></tr></thead><tbody>'
      + fasce.map((x) => '<tr><td>' + x.nome + '</td><td>' + barra(somma(x.pub, 'cantieri')) + barra(somma(x.pri, 'cantieri'), 'pri') + '</td>' + cellaLav(x.f) + '<td data-t="Pubblici">' + opere(x.pub) + '</td><td data-t="Privati">' + opere(x.pri) + '</td></tr>').join('')
      + '<tr class="com-tot"><td>Totale</td><td>' + num(cp) + ' pubblici, ' + num(cr) + ' privati</td>' + cellaLav(undefined) + '<td data-t="Pubblici">' + opere(di(undefined, 'pubblico')) + '</td><td data-t="Privati">' + opere(di(undefined, 'privato')) + '</td></tr></tbody></table></div>';
    if (enti.length) {
      /* importo e opera dei cantieri dell'ente: «oltre 15.000.000 €: 41 stradali, 3 civili» */
      const conDett = enti.some((r) => Array.isArray(r.dettaglio)), conLav = enti.some((r) => r.lavori != null);
      const dettaglio = (r) => {
        const m = new Map(); (r.dettaglio || []).forEach((x) => { const k = x.imp == null ? 'importo non indicato' : FASCE[x.imp] || 'importo non indicato'; m.set(k, (m.get(k) || []).concat(x)); });
        return [...m].map(([k, righe]) => '<div>' + k + ': ' + opere(righe) + '</div>').join('') || '—';
      };
      const tabEnti = (l) => '<div class="com-tab-box"><table class="com-tab com-enti"><thead><tr><th>Ente pubblico</th>' + (conDett ? '<th>Importo e opera</th>' : '') + '<th class="n">Cantieri</th>' + (conLav ? '<th class="n">Lavori</th>' : '') + '<th class="n">Visite</th><th class="n">% dei pubblici</th></tr></thead><tbody>'
        + l.map((r) => '<tr><td>' + esc(nomeEnte(r.nome)) + '</td>' + (conDett ? '<td class="com-det">' + dettaglio(r) + '</td>' : '') + '<td class="n" data-t="Cantieri">' + num(r.cantieri) + '</td>' + (conLav ? '<td class="n" data-t="Lavori">' + num(r.lavori) + '</td>' : '') + '<td class="n" data-t="Visite">' + num(r.visite) + '</td><td class="n" data-t="Dei pubblici">' + (quota(r.cantieri, cp) || '—') + '</td></tr>').join('') + '</tbody></table></div>';
      const resto = enti.slice(ENTI_IN_VISTA);
      h += '<h5 class="com-h5">Chi sono i committenti pubblici: ' + num(enti.length) + (enti.length === 1 ? ' ente' : ' enti') + '</h5>' + tabEnti(enti.slice(0, ENTI_IN_VISTA))
        + (resto.length ? '<details class="com-altri"><summary>' + (resto.length === 1 ? "L'altro ente" : 'Gli altri ' + num(resto.length) + ' enti') + ' (' + num(somma(resto, 'cantieri')) + (somma(resto, 'cantieri') === 1 ? ' cantiere' : ' cantieri') + ')</summary>' + tabEnti(resto) + '</details>' : '');
    }
    const primo = enti[0];
    return sezione(3, titolo, h, 'Importo, opera e committente dalla scheda del cantiere. <b>Ogni lotto conta come un cantiere</b>, quindi le grandi opere a lotti (tram, strade) pesano più volte'
      + (primo && cp && +primo.cantieri >= SOGLIA_PICCOLO ? ': «' + esc(nomeEnte(primo.nome)) + '» da solo fa ' + num(primo.cantieri) + ' dei ' + num(cp) + ' cantieri pubblici' : '') + '.'
      + (lav ? ' <b>Lavoro</b> = i lotti con lo stesso codice CNCE o nati dallo stesso cantiere, contati una volta nella fascia più alta; il tram conta per tre tratte.' : '') + ' Dei committenti privati ci sono solo i totali.', true);
  }

  /* ── Tutto il contenuto, dai dati di dash_commissione ── */
  function costruisci(d, per, comuni) {
    per = per || periodo('');
    if (!d || typeof d !== 'object' || !(+d.visite >= 0)) return '<p class="com-errore">⚠ Non sono riuscito a leggere le statistiche per la Commissione: i dati arrivati non sono completi. Riprova.</p>';
    const T = +d.visite || 0;
    let h = '<p class="com-periodo">' + esc(maiusc(per.nome)) + ', per data della visita · <b>vale solo il filtro Esercizio</b> · nessun numero è per singolo tecnico.</p>';
    if (!T) return h + '<p class="com-nota">Nessuna visita nel periodo scelto.</p>';

    const com = Array.isArray(d.committente) ? d.committente : [];
    const ruo = Array.isArray(d.ruolo) ? d.ruolo : [];
    const sub = Array.isArray(d.subappalto) ? d.subappalto : [];
    const cei = Array.isArray(d.ceiv) ? d.ceiv : [];
    const aree = Array.isArray(d.aree) ? d.aree : [];
    const so = d.sospese || {};
    const ct = (c, s) => com.filter((r) => r.ct === c && (s == null || !!r.serv === s));
    const priv = ct('privato'), pub = ct('pubblico');
    const rSub = ruo.find((r) => r.ruolo === 'subappaltatrice') || { visite: 0, nc: 0 };

    // in testa: i quattro numeri della pagina e la legenda in una riga
    const kpi = [
      [quota(d.con_nc, T), 'visite con almeno una non conformità (' + num(d.con_nc) + ' su ' + num(T) + ')'],
      [quota(somma(priv, 'nc'), somma(priv, 'visite')) || '—', 'nei cantieri privati, contro ' + (quota(somma(pub, 'nc'), somma(pub, 'visite')) || '—') + ' dei pubblici'],
      [+rSub.visite >= SOGLIA_PICCOLO ? quota(rSub.nc, rSub.visite) : '—', "quando l'impresa visitata è una subappaltatrice (" + num(rSub.visite) + ' visite)'],
    ];
    h += '<div class="com-kpi">' + kpi.map((k) => '<div><b>' + esc(k[0]) + '</b><span>' + esc(k[1]) + '</span></div>').join('') + '</div>';
    h += '<p class="com-leggi"><b>Come si leggono.</b> <b>% NC</b> = visite con almeno una NC− o NC+ nella check-list (ogni visita conta una volta) · <b>NC gravi</b> = visite con almeno una NC+ · <b>% rischio</b> = IPC medio o alto · impresa di riferimento = la principale della visita · escluse le eliminate · <span class="com-piccolo">pochi dati</span> = meno di ' + SOGLIA_PICCOLO + ' visite · ⚠ = meno di ' + SOGLIA_POCHE + ', da leggere con prudenza.</p>';
    h += '<div class="com-griglia">';

    /* 07/11/2026, regola dell'utente: le statistiche si fanno coi dati scritti dal tecnico nel verbale. La sezione
       «Dimensione dell'impresa» usava i dipendenti dell'anagrafica (imprese.numero_addetti), che non si usano mai:
       tolta qui e nel database (dash_commissione_calcolo non li calcola più). */
    // 2. committente
    const rCom = [];
    [['privato', 'Privato'], ['pubblico', 'Pubblico'], ['non_indicato', 'Committente non indicato']].forEach(([k, nome]) => {
      const tutte = ct(k); const v = somma(tutte, 'visite'); if (!v) return;
      rCom.push({ cls: 'com-capo', celle: [nome, num(v), num(somma(tutte, 'nc')), perc(somma(tutte, 'nc'), v), perc(somma(tutte, 'rischio'), v, 'r')] });
      [[false, 'altre visite'], [true, 'su richiesta o in serie']].forEach(([s, sn]) => {
        const g = ct(k, s); const n = somma(g, 'visite');
        rCom.push({ cls: 'com-sotto', celle: [sn, num(n), num(somma(g, 'nc')), perc(somma(g, 'nc'), n), perc(somma(g, 'rischio'), n, 'r')] });
      });
    });
    h += sezione(1, 'Committente pubblico o privato', tabella(['Committente e tipo di visita', 'Visite', 'Con NC', '% NC', '% rischio'], rCom),
      'Committente dalla sua scheda. «Su richiesta o in serie» = visite su richiesta, in serie e consulenze con attestazione; «altre» = programmate, del CPT, stage, segnalazioni.');

    // 3. ruolo e subappalto
    const sSi = sub.find((r) => r.con_sub) || { visite: 0, nc: 0 }, sNo = sub.find((r) => !r.con_sub) || { visite: 0, nc: 0 };
    h += sezione(2, 'Affidataria o subappaltatrice', tabella(["Ruolo dell'impresa visitata", 'Visite', 'Con NC', '% NC', 'NC gravi', '% rischio'],
      ruo.map((r) => ({ celle: [esc(RUOLI[r.ruolo] || maiusc(r.ruolo)), num(r.visite), num(r.nc), perc(r.nc, r.visite), num(r.ncg), perc(r.rischio, r.visite, 'r')] }))),
      "Ruolo dell'impresa principale. Con subappaltatrici fra le presenti: " + (quota(sSi.nc, sSi.visite) || '—') + ' di visite con NC (' + num(sSi.visite) + ' visite); senza: ' + (quota(sNo.nc, sNo.visite) || '—') + ' (' + num(sNo.visite) + ').');

    // importo lavori, opera e committente (22/12/2026), a tutta larghezza
    h += sezioneImporti(d);

    // 4. imprese C.E.I.V. e servizi
    const c = (g, ce) => cei.find((r) => r.g === g && !!r.ceiv === ce) || { imprese: 0, visite: 0 };
    const rCei = [['servizi', 'Servizi su richiesta', 'com-capo'], ['serie', 'visite in serie', 'com-sotto'], ['richiesta', 'su richiesta', 'com-sotto'], ['consulenze', 'consulenze con attestazione', 'com-sotto'], ['altre', 'Tutte le altre visite', 'com-capo']]
      .map(([g, nome, cls]) => ({ cls, celle: [nome, num(c(g, true).imprese), num(c(g, true).visite), num(c(g, false).imprese), num(c(g, false).visite)] }));
    const fo = d.cassa_foto || {};
    const tutteCeiv = c('tutte', true).imprese, servCeiv = c('servizi', true).imprese;
    h += sezione(4, 'Imprese C.E.I.V. e servizi', tabella(['', 'Imprese C.E.I.V.', 'Visite', 'Non iscritte', 'Visite'], rCei),
      'Imprese C.E.I.V. visitate: <b>' + num(tutteCeiv) + '</b>, di cui ' + num(servCeiv) + (tutteCeiv && servCeiv ? ' (' + quota(servCeiv, tutteCeiv) + ')' : '') + ' con un servizio. C.E.I.V. = attiva o sospesa nella foto del verbale (alla data della visita per ' + num(fo.alla_data_visita) + ' visite, stato attuale fotografato per ' + num(fo.stato_attuale) + (+fo.senza_foto ? ', stato di oggi per ' + num(fo.senza_foto) + ' senza foto' : '') + "). Un'impresa può stare in più righe.");

    // 5. sospese: solo conteggi
    h += sezione(5, 'Imprese sospese in Cassa Edile',
      "<div class=\"com-mini\"><div><b>" + num(so.principali_visite) + "</b><span>visite rivolte a un'impresa sospesa, a <em>" + num(so.principali_imprese) + '</em> imprese</span></div>'
      + "<div><b>" + num(so.tutte_visite) + "</b><span>visite con almeno un'impresa sospesa fra tutte le presenti: <em>" + num(so.tutte_imprese) + '</em> imprese</span></div></div>',
      "«Sospesa»: iscrizione alla Cassa sospesa, di solito per un'irregolarità nei versamenti; l'impresa però lavora. Solo conteggi: l'elenco qui non si mostra. Stato dalla foto del verbale.");

    // 6. territorio, a tutta larghezza
    const aPd = aree.filter((r) => r.area_id !== 'fuori' && r.area_id !== 'non_assegnato');
    const rAree = aree.map((r) => {
      const spec = r.area_id === 'fuori' || r.area_id === 'non_assegnato';
      const nomi = Array.isArray(r.comuni_nomi) ? r.comuni_nomi.map(esc).join(', ') : '';
      return { cls: r.area_id === 'non_assegnato' ? 'com-allarme' : spec ? 'com-grigia' : '',
        celle: [esc(r.nome) + (r.descrizione ? ' <span class="com-desc">(' + esc(r.descrizione) + ')</span>' : '') + (nomi ? ' <span class="com-desc">' + nomi + '</span>' : ''),
          num(r.visite), '<span class="com-p com-p-q"><i><b style="width:' + Math.round((+r.visite || 0) / T * 100) + '%"></b></i>' + (quota(r.visite, T) || '—') + '</span>', num(r.cantieri),
          spec ? num(r.comuni_toccati) : num(r.comuni_toccati) + ' su ' + num(r.comuni_area), perc(r.nc, r.visite), perc(r.rischio, r.visite, 'r')] };
    });
    h += sezione(6, 'Le visite sul territorio', tabella(['Area', 'Visite', 'Quota', 'Cantieri', 'Comuni toccati', '% NC', '% rischio'], rAree)
      + (aree.some((r) => r.area_id === 'non_assegnato') ? '<p class="com-errore">⚠ Ci sono visite in comuni della provincia che nessuna area comprende: va aggiunto il comune in aree_territorio_comuni.</p>' : '')
      + '<details class="com-comuni"><summary>Quali comuni stanno in ogni area</summary>' + elencoComuni(aPd, comuni) + '</details>',
      'I ' + num(somma(aPd, 'comuni_area')) + ' comuni della provincia in ' + aPd.length + ' aree geografiche, indipendenti dalle zone dei tecnici; «comuni toccati» = con almeno una visita. Le aree le decide la segreteria (tabella aree_territorio).', true);
    return h + '</div>';
  }

  function elencoComuni(aree, comuni) {
    if (comuni === undefined) return '<p class="com-nota">Carico l\'elenco…</p>';
    if (!comuni) return '<p class="com-errore">⚠ Non sono riuscito a leggere l\'elenco dei comuni delle aree.</p>';
    return aree.map((a) => {
      const nomi = (comuni[a.area_id] || []).slice().sort((x, y) => x.localeCompare(y, 'it'));
      return '<p><b>' + esc(a.nome) + (a.descrizione ? ' (' + esc(a.descrizione) + ')' : '') + '</b>: ' + (nomi.length ? nomi.map(esc).join(', ') : '—') + '.</p>';
    }).join('');
  }

  /* ── In pagina ── */
  const CSS = '#card-commissione p{margin:0}'
    + '#card-commissione .com-periodo{font-size:12.5px;color:#565c66;margin:0 0 10px}'
    + '.com-kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 8px}'
    + '.com-kpi div{border:1px solid var(--border,#e2e2e2);border-radius:8px;padding:7px 11px;display:flex;align-items:center;gap:10px}'
    + '.com-kpi b{font-size:20px;color:var(--orange,#e7500f);white-space:nowrap}.com-kpi span{font-size:11.5px;color:#565c66;line-height:1.3}'
    + '#card-commissione .com-leggi{font-size:11.5px;color:#666;line-height:1.5;background:#f6f6f7;border-radius:6px;padding:6px 10px;margin:0 0 12px}'
    + '.com-griglia{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}'
    + '.com-sez{border:1px solid var(--border,#e2e2e2);border-radius:10px;padding:10px 12px 9px;min-width:0}.com-sez.com-largo{grid-column:1/-1}'
    + '#card-commissione .com-sez h4{display:flex;align-items:center;gap:7px;margin:0 0 6px;font-size:14px;color:#333}'
    + '#card-commissione .com-sez h4 span{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--orange,#e7500f);color:#fff;font-size:11.5px;flex:none}'
    + '.com-due{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:18px}'
    + '#card-commissione .com-sottot{font-size:10.5px;font-weight:600;color:#999;text-transform:uppercase;letter-spacing:.3px;margin:0 0 2px}'
    + '#card-commissione .com-nota{font-size:11.5px;color:#777;margin:7px 0 0;line-height:1.45}'
    + '.com-errore{color:#c0392b;font-size:13px}'
    + '.com-tab-box{overflow-x:auto}.com-tab{width:100%;border-collapse:collapse;font-size:12.5px}'
    + '.com-tab th{text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.2px;color:#888;border-bottom:1.5px solid #ddd;padding:3px 6px;font-weight:600;white-space:nowrap}'
    + '.com-tab td{border-bottom:1px solid #f0f0f0;padding:3px 6px;line-height:1.3}.com-tab .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}'
    + '.com-tab th:first-child{width:34%}.com-tab tbody tr:hover td{background:#fafafa}'
    + '.com-tab tr.com-tot td{font-weight:700;border-top:1.5px solid #ddd;border-bottom:0}.com-tab tr.com-capo td{font-weight:700}'
    + '.com-tab tr.com-sotto td:first-child{padding-left:18px;color:#565c66}.com-tab tr.com-grigia td{color:#999}.com-tab tr.com-allarme td{color:#c0392b}'
    + '.com-p{display:inline-flex;align-items:center;gap:6px}.com-p i{display:inline-block;width:40px;height:6px;background:#eee;border-radius:3px;overflow:hidden}'
    + '.com-p i b{display:block;height:100%;background:var(--orange,#e7500f)}.com-p-r i b{background:#565c66}.com-p-q i b{background:#9aa0a8}'
    + '.com-piccolo{font-size:10.5px;color:#aaa;font-style:italic;cursor:help}.com-poche{color:#b07d00;cursor:help;font-size:11px}.com-vuoto{color:#bbb}.com-desc{font-size:11px;color:#999;font-weight:400}'
    + '#card-commissione .com-riass{font-size:12.5px;color:#333;margin:0 0 8px;line-height:1.5}.com-q{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 2px;background:var(--orange,#e7500f)}.com-q-pri{background:#565c66}'
    + '.com-imp th:first-child{width:17%}.com-imp th:nth-child(2){width:22%}.com-imp .com-lav{white-space:nowrap}.com-imp td{vertical-align:middle;padding:5px 6px}.com-imp td:first-child{white-space:nowrap}.com-imp td:nth-child(n+3){font-size:11.5px;color:#565c66}'
    + '.com-enti th:first-child{width:27%}.com-enti td{vertical-align:top}.com-enti .com-det{font-size:11.5px;color:#565c66;font-variant-numeric:tabular-nums}'
    + '.com-b{display:flex;align-items:center;gap:6px;height:13px;margin:1px 0}.com-b i{display:block;flex:none;max-width:calc(100% - 34px);height:9px;border-radius:0 3px 3px 0;background:var(--orange,#e7500f)}.com-b-pri i{background:#565c66}.com-b span{font-size:11.5px;color:#333;font-variant-numeric:tabular-nums}'
    + '#card-commissione .com-h5{font-size:12.5px;color:#333;margin:14px 0 4px}'
    + '.com-mini{display:grid;grid-template-columns:1fr 1fr;gap:8px}.com-mini div{background:#f6f6f7;border-radius:8px;padding:8px 10px}'
    + '.com-mini b{display:block;font-size:22px;color:var(--orange,#e7500f)}.com-mini span{font-size:12px;color:#565c66}.com-mini em{font-style:normal;font-weight:700}'
    + '.com-comuni,.com-altri{margin:6px 0 0;font-size:12px;color:#565c66}.com-comuni summary,.com-altri summary{cursor:pointer;font-weight:600;color:#333;font-size:12px}#card-commissione .com-comuni p{margin:3px 0}'
    + '@media (max-width:1100px){.com-griglia,.com-due{grid-template-columns:minmax(0,1fr)}.com-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '@media (max-width:560px){.com-kpi,.com-mini{grid-template-columns:minmax(0,1fr)}.com-p i{display:none}.com-tab{font-size:11.5px}.com-tab th:first-child{width:auto}.com-tab td,.com-tab th{padding:3px 4px}.com-sez{padding:8px}.com-imp,.com-imp tbody,.com-imp tr,.com-imp td{display:block;width:auto}.com-imp thead{display:none}.com-imp tr{border-bottom:1px solid #e6e6e6;padding:5px 0}.com-imp td,.com-tab.com-imp tr.com-tot td{border:0;padding:1px 4px}.com-imp td:first-child{font-weight:700}.com-imp td[data-t]::before,.com-enti td[data-t]::before{content:attr(data-t) ": ";color:#888}.com-enti,.com-enti tbody,.com-enti tr,.com-enti td{display:block;width:auto}.com-enti thead{display:none}.com-enti tr{border-bottom:1px solid #e6e6e6;padding:5px 0}.com-enti td{border:0;padding:1px 4px}.com-enti td:first-child{font-weight:700}.com-enti td.n{display:inline-block;text-align:left;padding-right:10px}}';

  let _giro = 0, _comuni;
  function scheda() {
    if (typeof document === 'undefined') return null;
    let c = document.getElementById('card-commissione');
    if (c) return c;
    const sez = document.getElementById('view-statistiche'); if (!sez) return null;
    if (!document.getElementById('com-stile')) { const st = document.createElement('style'); st.id = 'com-stile'; st.textContent = CSS; document.head.appendChild(st); }
    c = document.createElement('div');
    c.className = 'card'; c.id = 'card-commissione'; c.style.display = 'none';
    c.innerHTML = '<h3>🏛️ Per la Commissione Salute e Sicurezza</h3><div id="com-corpo"></div>';
    const kpi = document.getElementById('dash-kpi');
    if (kpi && kpi.parentNode === sez) sez.insertBefore(c, kpi.nextSibling); else sez.appendChild(c);
    const fE = document.getElementById('fd-eserc');
    if (fE) fE.addEventListener('change', () => { if (c.style.display !== 'none') carica(); });
    return c;
  }
  async function leggiComuni(sb) {
    try {
      const [a, ci] = await Promise.all([
        sb.from('aree_territorio_comuni').select('comune_cod,area_id'),
        sb.from('comuni_istat').select('cod,nome').eq('prov', 'PD').is('soppresso_il', null)]);
      if (a.error || ci.error || !a.data || !ci.data) return null;
      const nomi = {}; ci.data.forEach((r) => { nomi[r.cod] = r.nome; });
      const out = {}; a.data.forEach((r) => { (out[r.area_id] = out[r.area_id] || []).push(nomi[r.comune_cod] || r.comune_cod); });
      return out;
    } catch (e) { return null; }
  }
  async function carica() {
    const c = scheda(); if (!c) return;
    const corpo = c.querySelector('#com-corpo');
    const sb = W.sb;
    const fE = document.getElementById('fd-eserc');
    const per = periodo(fE ? fE.value : '');
    const giro = ++_giro;
    corpo.innerHTML = '<p class="com-nota">Calcolo le statistiche per ' + esc(per.nome) + '…</p>';
    let data = null, err = null;
    try {
      if (!sb) throw new Error('collegamento al database non pronto');
      const r = await sb.rpc('dash_commissione', { p_da: per.da, p_a: per.a }); data = r.data; err = r.error;
    } catch (e) { err = e; }
    if (giro !== _giro) return;   // nel frattempo è cambiato l'esercizio
    if (err || !data) {
      console.warn('dash_commissione:', err);
      corpo.innerHTML = '<p class="com-errore">⚠ Non sono riuscito a leggere le statistiche per la Commissione: riprova. Nessun numero è mostrato, perché non sarebbe vero.</p>';
      return;
    }
    corpo.innerHTML = costruisci(data, per, _comuni);
    if (_comuni === undefined) {
      const cm = await leggiComuni(sb);
      if (cm) _comuni = cm;
      if (giro !== _giro) return;
      const det = corpo.querySelector('.com-comuni');
      if (det) det.innerHTML = '<summary>Quali comuni stanno in ogni area</summary>' + elencoComuni((data.aree || []).filter((r) => r.area_id !== 'fuori' && r.area_id !== 'non_assegnato'), cm || null);
    }
  }
  function mostra() { const c = scheda(); if (!c) return; const prima = c.style.display === 'none'; c.style.display = ''; c.classList.remove('v2-nasc'); if (prima) carica(); }
  function nascondi() { const c = scheda(); if (c) c.style.display = 'none'; }

  if (typeof document !== 'undefined') scheda();
  W.statCommissione = { costruisci, periodo, quota, perc, elencoComuni, nomeEnte, mostra, nascondi, carica, SOGLIA_PICCOLO, SOGLIA_POCHE };
})();
