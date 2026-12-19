/* ============================================================
   STATISTICHE DELLE CONSULENZE — Gestionale Visite (19/12/2026)

   Sottopagina «💬 Consulenze» delle 📊 Statistiche (veste-v2.js,
   GRUPPI_STAT e SOTTOPAGINE), accanto ai cicli di visita.

   - I numeri li calcola il database: dash_consulenze(p_da, p_a), sui
     rapporti di consulenza e sulle risposte ai quesiti DEFINITIVI del
     periodo (data del rapporto). Un rapporto con più argomenti conta
     sotto ciascuno: la somma degli argomenti supera le consulenze.
   - Vale solo il filtro Esercizio, e nessun numero è per singolo
     tecnico: la pagina la vedono anche Presidenza e Consiglio.
   - C.E.I.V. = impresa iscritta secondo la lista della Cassa (attiva o
     sospesa). Le consulenze senza impresa in anagrafica non si contano.
   - Contano anche le consulenze dello STORICO (stato «storico»),
     ricostruite dai documenti senza numero: la pagina dice quante
     sono, quante non hanno l'argomento e quanti incontri non hanno
     la durata, perché lì il dato manca e non è zero.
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
  const LUOGHI = { sede_impresa: "In sede dell'impresa", cantiere: 'In cantiere', sede_formedil: 'Nella nostra sede', distanza: 'A distanza',
    scritto: 'Quesito, risposta scritta', telefono: 'Quesito, al telefono e per iscritto', 'non indicato': 'Non indicato' };

  function periodo(fE) {
    const y = +String(fE || '').slice(0, 4);
    if (!y) return { da: null, a: null, nome: 'tutto il periodo' };
    return { da: y + '-10-01', a: (y + 1) + '-09-30', nome: "l'esercizio " + y + '/' + (y + 1) };
  }

  const barre = (righe, max) => '<div class="cons-barre">' + righe.map(([nome, n]) =>
    '<div class="cons-riga"><span class="cons-nome">' + esc(nome) + '</span><span class="cons-barra"><b style="width:'
    + Math.max(2, Math.round(n / (max || 1) * 100)) + '%"></b></span><span class="cons-n">' + n + '</span></div>').join('') + '</div>';

  function costruisci(d, per) {
    const testa = '<p class="cic-periodo">' + esc(per.nome.charAt(0).toUpperCase() + per.nome.slice(1))
      + ' · rapporti definitivi e dello storico (data del rapporto) · <b>vale solo il filtro Esercizio</b> · nessun numero è per singolo tecnico.</p>';
    if (!d.totale) {
      return testa + '<p class="cic-nota">Nessun rapporto di consulenza nel periodo scelto. I rapporti si scrivono nel gestionale dal 19/12/2026'
        + (d.dal ? '; il più vecchio, contando lo storico, è del ' + esc(dIt(d.dal)) : '') + '.</p>';
    }
    const kpi = '<div class="cic-kpi">'
      + '<div><b>' + d.totale + '</b><span>consulenze nel periodo</span></div>'
      + '<div><b>' + d.incontri + ' · ' + d.quesiti + '</b><span>con incontro · quesiti</span></div>'
      + '<div><b>' + ore(d.minuti_incontro) + ' h</b><span>ore di incontro</span></div>'
      + '<div><b>' + quota(d.ceiv, d.totale) + '</b><span>a imprese C.E.I.V. (' + d.ceiv + ' su ' + d.totale + ')</span></div>'
      + '</div>'
      + (+d.storici ? '<p class="cic-nota">Di cui <b>' + d.storici + '</b> dallo storico, ricostruite dai documenti'
        + (+d.storici_senza_argomento ? ' (' + d.storici_senza_argomento + ' senza argomento: non contano nelle barre)' : '') + '.'
        + (+d.incontri_senza_durata ? ' ' + d.incontri_senza_durata + (d.incontri_senza_durata == 1 ? ' incontro non ha' : ' incontri non hanno') + ' la durata scritta: le ore sono quelle documentate.' : '') + '</p>' : '');
    const args = (d.per_argomento || []).map((a) => [a.descrizione, +a.n]);
    const maxA = Math.max(1, ...args.map((a) => a[1]));
    const luoghi = Object.entries(d.per_luogo || {}).map(([k, n]) => [LUOGHI[k] || k, +n]).sort((a, b) => b[1] - a[1]);
    const maxL = Math.max(1, ...luoghi.map((a) => a[1]));
    const seguito = [['Hanno portato a un corso', +d.seguito_formazione], ['Hanno proposto un sopralluogo', +d.seguito_sopralluogo], ['Hanno fissato un nuovo incontro', +d.seguito_incontro]];
    return testa + kpi + '<div class="cons-griglia">'
      + '<section class="cic-sez"><h4>Consulenze per argomento</h4>' + barre(args, maxA)
      + '<p class="cic-nota">Una consulenza con più argomenti conta sotto ciascuno.</p></section>'
      + '<section class="cic-sez"><h4>Dove e come</h4>' + barre(luoghi, maxL) + '</section>'
      + '<section class="cic-sez"><h4>Seguito proposto</h4>' + barre(seguito, Math.max(1, d.totale))
      + '<p class="cic-nota">Su ' + d.totale + ' consulenze. Il sopralluogo proposto lo decide la segreteria.</p></section>'
      + '</div>'
      + (d.con_impresa < d.totale ? '<p class="cic-nota">' + (d.totale - d.con_impresa) + ' consulenze senza impresa in anagrafica: non entrano nella quota C.E.I.V.</p>' : '');
  }

  const CSS = '#card-consulenze p{margin:0}'
    + '.cons-griglia{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:8px}'
    + '.cons-riga{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) 34px;gap:8px;align-items:center;font-size:12.5px;margin:4px 0}'
    + '.cons-nome{color:#2c2c2a;line-height:1.3}.cons-n{text-align:right;font-weight:700;color:#2c2c2a}'
    + '.cons-barra{height:9px;background:#f0efec;border-radius:5px;overflow:hidden}.cons-barra b{display:block;height:100%;background:#e7500f;border-radius:5px}'
    + '@media (max-width:1100px){.cons-griglia{grid-template-columns:minmax(0,1fr)}}';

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
  function mostra() { const c = scheda(); if (!c) return; c.style.display = ''; c.classList.remove('v2-nasc'); carica(); }
  function nascondi() { const c = document.getElementById('card-consulenze'); if (c) c.style.display = 'none'; }

  W.statConsulenze = { periodo, costruisci, mostra, nascondi, carica };
  if (typeof document !== 'undefined') scheda();
})();
