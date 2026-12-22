/* ============================================================
   STATISTICHE DELLE CONSULENZE — Gestionale Visite
   (19/12/2026, rifatta il 22/12/2026 su richiesta dell'utente)

   Sottopagina «💬 Consulenze» delle 📊 Statistiche (veste-v2.js,
   GRUPPI_STAT e SOTTOPAGINE), accanto ai cicli di visita.

   - Si contano TUTTE le richieste di consulenza, i quesiti e le
     informazioni registrati dal 2013 (data della richiesta), non solo
     quelle che hanno un rapporto: fino al 22/12 la pagina ne mostrava
     31 su circa 350. I numeri li calcola il database: dash_consulenze(p_da, p_a).
   - L'esito dello storico è stato letto nelle note una per una
     (tabella consulenze_lettura). «Esito non scritto» NON vuol dire
     che non si sia risposto: è un limite di quello che c'è agli atti.
   - L'andamento mostra sempre tutti gli esercizi; il resto segue il
     filtro Esercizio. Gli altri filtri qui non valgono, e si nascondono.
   - Nessun numero è per singolo tecnico: la pagina la vedono anche
     Presidenza e Consiglio. Segreteria e tecnici solo come totali.
   - C.E.I.V. = impresa iscritta secondo la lista della Cassa di oggi
     (attiva o sospesa), sulle sole richieste con l'impresa in anagrafica.
   - Se la lettura non riesce si scrive «non sono riuscito a leggere»,
     mai zero.
   ============================================================ */
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : globalThis;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dIt = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
  const ore = (min) => String(Math.round((+min || 0) / 6) / 10).replace('.', ',');
  const quota = (n, d) => (d ? Math.round((+n || 0) / d * 100) + '%' : '—');
  const conta = (n, uno, piu) => '<b>' + n + '</b> ' + (+n === 1 ? uno : piu);
  const nomeEs = (y) => y + '/' + String(+y + 1).slice(2);

  const ESITI = [
    ['scritta', 'Risposta scritta'],
    ['telefono', 'Risposta al telefono'],
    ['incontro', 'Incontro o visita'],
    ['non_riuscita', 'Non andata a buon fine'],
    ['in_corso', 'Ancora aperta'],
    ['non_documentato', 'Esito non scritto nelle note', true],
  ];
  const TIPI = [
    ['informazioni', 'Informazioni'],
    ['quesito', 'Quesito o consulenza telefonica'],
    ['azienda', 'Consulenza in azienda o in cantiere'],
    ['sede', 'Consulenza nella nostra sede'],
  ];
  const CHI = [['tecnici', 'Tecnici'], ['segreteria', 'Segreteria'], ['altro', 'Direttore o non indicato', true]];

  function periodo(fE) {
    const y = +String(fE || '').slice(0, 4);
    if (!y) return { da: null, a: null, es: null, nome: 'tutto il periodo', inizio: 'In tutto il periodo' };
    return { da: y + '-10-01', a: (y + 1) + '-09-30', es: y, nome: "l'esercizio " + y + '/' + (y + 1), inizio: "Nell'esercizio " + y + '/' + (y + 1) };
  }

  /* righe: [nome, n, grigia]. La barra è la quota sul totale delle richieste; con zero non c'è barra. */
  function barre(righe, tot, max) {
    const m = max || Math.max(1, ...righe.map((r) => r[1]));
    return '<table class="cons-tab"><tbody>' + righe.map(([nome, n, grigia]) =>
      '<tr' + (grigia ? ' class="cons-grigia"' : '') + '><th scope="row">' + esc(nome) + '</th><td class="cons-barra">'
      + (n ? '<i style="width:' + Math.max(1, Math.round(n / m * 1000) / 10) + '%"></i>' : '') + '</td><td class="cons-n">' + n + '</td>'
      + '<td class="cons-p">' + (tot >= 10 ? quota(n, tot) : '') + '</td></tr>').join('') + '</tbody></table>';
  }
  const sezione = (titolo, corpo, nota, cls) => '<section class="cic-sez' + (cls ? ' ' + cls : '') + '"><h4>' + titolo + '</h4>' + corpo + (nota ? '<p class="cic-nota">' + nota + '</p>' : '') + '</section>';

  /* tutti gli esercizi dal primo all'ultimo, anche quelli senza richieste: un buco non deve sparire */
  function esercizi(righe) {
    if (!righe.length) return [];
    const per = new Map(righe.map((r) => [+r.es, r]));
    const da = Math.min(...per.keys()), a = Math.max(...per.keys());
    const out = [];
    for (let y = da; y <= a; y++) out.push(per.get(y) || { es: y, n: 0, covid: 0 });
    return out;
  }
  const inCorso = (y) => { const o = new Date(); return +y === o.getFullYear() - (o.getMonth() < 9 ? 1 : 0); };
  function andamento(d, per) {
    const righe = esercizi(d.andamento || []);
    if (!righe.length) return '';
    const max = Math.max(1, ...righe.map((r) => +r.n));
    const alt = (n) => Math.round(n / max * 1000) / 10;
    const col = righe.map((r) => {
      const altre = r.n - r.covid;
      const testo = 'Esercizio ' + r.es + '/' + (+r.es + 1) + ': ' + r.n + (+r.n === 1 ? ' richiesta' : ' richieste') + (r.covid ? ', di cui ' + r.covid + ' sul COVID-19' : '');
      return '<li class="' + (per.es && per.es !== +r.es ? 'cons-spenta' : '') + '" title="' + esc(testo) + '"><span class="cons-sr">' + esc(testo) + '</span>'
        + '<div class="cons-asta" aria-hidden="true"><em>' + r.n + '</em>'
        + (r.covid ? '<i class="cons-covid" style="height:' + alt(r.covid) + '%"></i>' : '')
        + (altre ? '<i style="height:' + alt(altre) + '%"></i>' : '') + '</div>'
        + '<small aria-hidden="true">' + nomeEs(r.es) + '</small></li>';
    }).join('');
    const c = (r, k) => (+r[k] ? r[k] : '<span class="cons-zero">0</span>');
    const tab = '<details class="cons-dett"><summary>Vedi i numeri, con gli esiti di ogni esercizio</summary><div class="cic-tab-box"><table class="cic-tab"><thead><tr><th>Esercizio</th><th class="n">Richieste</th><th class="n">COVID-19</th>'
      + ESITI.map((e) => '<th class="n">' + e[1] + '</th>').join('') + '</tr></thead><tbody>'
      + righe.slice().reverse().map((r) => '<tr' + (per.es === +r.es ? ' class="cons-scelta"' : '') + '><td>' + r.es + '/' + (+r.es + 1) + '</td><td class="n"><b>' + r.n + '</b></td><td class="n">' + c(r, 'covid') + '</td>'
        + ESITI.map((e) => '<td class="n">' + c(r, e[0]) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></details>';
    return sezione('Le richieste, un esercizio dopo l\'altro',
      '<p class="cons-legenda"><span><i></i>Altri argomenti</span><span><i class="cons-covid"></i>COVID-19</span></p><ol class="cons-colonne">' + col + '</ol>' + tab,
      'L\'esercizio va dal 1° ottobre al 30 settembre. Il grafico mostra sempre tutti gli esercizi' + (per.es ? ': quello scelto è in colore pieno' : '') + '.' + (inCorso(righe[righe.length - 1].es) ? ' L\'ultimo è ancora in corso.' : ''), 'cons-largo');
  }

  function rapporti(r, per) {
    if (!r || !+r.n) {
      if (per.a && per.a < '2026-12-19') return '';
      return '<p class="cic-nota cons-largo">Ore di incontro e seguito proposto si contano dai rapporti scritti col gestionale (dal 19/12/2026): nel periodo scelto non ce n\'è ancora nessuno.</p>';
    }
    return sezione('I rapporti scritti col gestionale',
      '<p class="cons-frase">' + conta(r.n, 'rapporto definitivo', 'rapporti definitivi') + ', di cui ' + conta(r.incontri, 'con incontro', 'con incontro') + (+r.minuti ? ' per <b>' + ore(r.minuti) + '</b> ore' : '') + '.</p>'
      + barre([['Hanno proposto un corso', +r.formazione], ['Hanno proposto un sopralluogo', +r.sopralluogo], ['Hanno fissato un nuovo incontro', +r.incontro]], +r.n, +r.n),
      'Dal 19/12/2026, per data del rapporto. Il sopralluogo proposto lo decide la segreteria.', 'cons-largo');
  }

  function costruisci(d, per) {
    const tot = +d.totale || 0;
    const testa = '<p class="cic-periodo">Richieste di consulenza, quesiti e informazioni arrivati all\'Area' + (d.dal ? ' dal ' + esc(dIt(d.dal)) : '')
      + ', per data della richiesta. Nessun numero è per singolo tecnico.</p>';
    if (!tot) {
      return testa + '<p class="cons-frase">Per ' + esc(per.nome) + ' non è registrata nessuna richiesta.</p><div class="cons-griglia">' + andamento(d, per) + '</div>';
    }
    const e = d.per_esito || {}, val = (o, voci) => voci.map(([k, nome, g]) => [nome, +(o || {})[k] || 0, g]);
    const risposte = (+e.scritta || 0) + (+e.telefono || 0) + (+e.incontro || 0);
    const conImpresa = +d.con_impresa || 0, senza = tot - conImpresa;
    const frase = '<p class="cons-frase">' + esc(per.inizio) + ': ' + conta(tot, 'richiesta', 'richieste')
      + (conImpresa ? (senza ? ', <b>' + conImpresa + '</b> delle quali da ' : ' da ') + conta(d.imprese, 'impresa', 'imprese') + (senza ? ' in anagrafica' : '') : '') + '. '
      + (risposte === tot ? (tot === 1 ? 'Ha' : 'Tutte hanno') + ' una risposta agli atti.' : '<b>' + risposte + '</b> ' + (risposte === 1 ? 'ha' : 'hanno') + ' una risposta agli atti' + (tot >= 10 ? ' (' + quota(risposte, tot) + ')' : '') + '.') + ' '
      + (conImpresa ? 'Da imprese iscritte alla C.E.I.V.: <b>' + d.ceiv + '</b> su ' + conImpresa + (conImpresa >= 10 ? ' (' + quota(d.ceiv, conImpresa) + ')' : '') + '.' : '') + '</p>'
      + '<p class="cic-nota">' + (senza ? (senza === 1 ? '1 richiesta non ha' : senza + ' richieste non hanno') + ' un\'impresa in anagrafica (professionisti, privati, enti) e non ' + (senza === 1 ? 'entra' : 'entrano') + ' nel conto C.E.I.V. ' : '')
      + 'L\'iscrizione è quella della lista della Cassa di oggi, attiva o sospesa.</p>';
    const arg = (d.per_argomento || []).map((a) => [a.descrizione, +a.n, a.codice === 'altro']);
    const esiti = val(e, ESITI).filter((r) => r[1]);
    return testa + frase + '<div class="cons-griglia">' + andamento(d, per)
      + sezione('Com\'è andata a finire', barre(esiti, tot),
        +e.non_documentato ? '«Esito non scritto» non vuol dire che non si sia risposto: la nota manca, o non dice com\'è finita.' : '')
      + sezione('Gli argomenti', barre(arg, tot), 'Una richiesta con più argomenti conta sotto ciascuno.', 'cons-alta')
      + sezione('Il tipo di richiesta', barre(val(d.per_tipo, TIPI), tot),
        'È il tipo registrato alla richiesta: una consulenza in azienda può essersi risolta al telefono, o non essersi fatta.')
      + sezione('Chi le ha seguite', barre(val(d.per_chi, CHI).filter((r) => r[1] || !r[2]), tot))
      + rapporti(d.rapporti, per) + '</div>';
  }

  const CSS = '#card-consulenze p{margin:0}#card-consulenze .cic-periodo{margin-bottom:8px}#card-consulenze section .cic-nota{margin-top:8px}'
    + '#card-consulenze .cons-frase{font-size:15px;line-height:1.55;color:#2c2c2a;max-width:110ch;margin-bottom:4px}'
    + '.cons-griglia{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px;align-items:start}'
    + '.cons-largo{grid-column:1/-1}.cons-alta{grid-row:span 3}'
    + '.cons-tab{width:100%;border-collapse:collapse;font-size:13px}.cons-tab th{width:46%;text-align:left;font-weight:400;color:#2c2c2a;padding:4px 10px 4px 0;line-height:1.3;border:0;background:none;text-transform:none;letter-spacing:0}'
    + '.cons-tab td{padding:4px 0;border:0}.cons-barra i{display:block;height:10px;background:var(--orange,#e7500f);border-radius:0 4px 4px 0}'
    + '.cons-tab .cons-n{width:38px;text-align:right;font-weight:700;color:#2c2c2a;font-variant-numeric:tabular-nums}.cons-tab .cons-p{width:44px;text-align:right;color:#565c66;font-size:12px;font-variant-numeric:tabular-nums}'
    + '.cons-grigia .cons-barra i{background:#a7acb3}'
    + '#card-consulenze .cons-legenda{display:flex;gap:16px;font-size:12px;color:#565c66;margin-bottom:4px}.cons-legenda i{display:inline-block;width:10px;height:10px;border-radius:2px;background:var(--orange,#e7500f);margin-right:5px}'
    + '.cons-colonne{list-style:none;margin:0;padding:0;display:flex;align-items:stretch;gap:4px;border-bottom:0}.cons-colonne li{flex:1 1 0;min-width:0;position:relative;text-align:center}'
    + '.cons-asta{height:170px;padding-top:18px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border-bottom:1px solid #c9ccd1}'
    + '.cons-asta em{font-style:normal;font-size:12.5px;font-weight:700;color:#2c2c2a;line-height:18px;margin-top:-18px;font-variant-numeric:tabular-nums}'
    + '.cons-asta i{display:block;width:min(34px,78%);background:var(--orange,#e7500f);flex:none}.cons-asta em+i{border-radius:4px 4px 0 0}.cons-asta i+i{border-top:2px solid #fff}'
    + '.cons-asta i.cons-covid,.cons-legenda i.cons-covid{background:#7d838c}.cons-colonne small{display:block;font-size:11.5px;color:#565c66;padding-top:4px;white-space:nowrap}'
    + '.cons-colonne li:hover .cons-asta{background:#f6f6f7}.cons-spenta .cons-asta i{opacity:.35}'
    + '.cons-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
    + '.cons-dett{margin-top:10px;font-size:12.5px}.cons-dett summary{cursor:pointer;color:#565c66;font-weight:600}.cons-dett table{margin-top:6px}.cons-zero{color:#b5b8bd}.cons-scelta td{background:#fff3ec}'
    /* qui vale solo l'esercizio: gli altri filtri e il conto delle visite si nascondono finché la pagina è aperta */
    + 'body.cons-aperta #dash-filtri .field:not(:first-child),body.cons-aperta #fd-count{display:none!important}'
    + '@media (max-width:1100px){.cons-griglia{grid-template-columns:minmax(0,1fr)}.cons-alta{grid-row:auto}}'
    + '@media (max-width:560px){.cons-colonne{gap:2px}.cons-colonne small{font-size:10px;white-space:normal;line-height:1.15;word-break:break-all}.cons-asta em{font-size:11px}.cons-tab th{width:52%}}';

  let _giro = 0;
  function scheda() {
    if (typeof document === 'undefined') return null;
    let c = document.getElementById('card-consulenze');
    if (c) return c;
    const sez = document.getElementById('view-statistiche'); if (!sez) return null;
    if (!document.getElementById('cons-stile')) { const st = document.createElement('style'); st.id = 'cons-stile'; st.textContent = CSS; document.head.appendChild(st); }
    c = document.createElement('div');
    c.className = 'card'; c.id = 'card-consulenze'; c.style.display = 'none';
    c.innerHTML = '<h3>💬 Consulenze</h3><div class="cic-corpo"></div>';
    const dopo = document.getElementById('card-miglioramento') || document.getElementById('card-cicli') || document.getElementById('dash-kpi');
    if (dopo && dopo.parentNode === sez) sez.insertBefore(c, dopo.nextSibling); else sez.appendChild(c);
    const fE = document.getElementById('fd-eserc');
    if (fE) fE.addEventListener('change', () => { if (c.style.display !== 'none') carica(); });
    return c;
  }
  async function carica() {
    const c = scheda(); if (!c) return;
    const corpo = c.querySelector('.cic-corpo');
    const fE = document.getElementById('fd-eserc');
    const per = periodo(fE ? fE.value : '');
    const giro = ++_giro;
    corpo.innerHTML = '<p class="cic-nota">Calcolo le statistiche delle consulenze per ' + esc(per.nome) + '…</p>';
    let data = null, err = null;
    try {
      if (!W.sb) throw new Error('collegamento al database non pronto');
      const r = await W.sb.rpc('dash_consulenze', { p_da: per.da, p_a: per.a }); data = r.data; err = r.error;
    } catch (e) { err = e; }
    if (giro !== _giro) return;
    if (err || !data) {
      console.warn('dash_consulenze:', err);
      corpo.innerHTML = '<p class="cic-errore">⚠ Non sono riuscito a leggere le statistiche delle consulenze' + (err && err.message ? ' (' + esc(err.message) + ')' : '') + ': riprova. Nessun numero è mostrato, perché non sarebbe vero.</p>';
      return;
    }
    corpo.innerHTML = costruisci(data, per);
  }
  function mostra() { const c = scheda(); if (!c) return; document.body.classList.add('cons-aperta'); c.style.display = ''; c.classList.remove('v2-nasc'); carica(); }
  function nascondi() { document.body.classList.remove('cons-aperta'); const c = document.getElementById('card-consulenze'); if (c) c.style.display = 'none'; }

  W.statConsulenze = { periodo, costruisci, esercizi, mostra, nascondi, carica };
  if (typeof document !== 'undefined') scheda();
})();
