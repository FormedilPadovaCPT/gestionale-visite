// node test/veste-v2.test.cjs
// (03/10/2026) La veste v2, nata come anteprima della sola segreteria, dalla sera dello stesso giorno è la veste di TUTTI.
// Quello che questi controlli tengono fermo:
//   · ognuno la vede col menu del SUO ruolo vero; solo la segreteria può guardare la pagina di un altro («Vedi come…»);
//   · (04/10/2026, deciso dall'utente) è l'UNICA veste: la vecchia scelta «classica» nel browser non conta più e si cancella;
//     senza nessuno collegato non cambia niente;
//   · gli agganci in index.html sono due righe in navTo, e non rompono niente se il file manca;
//   · menu e pagina di apertura per ruolo sono quelli decisi dall'utente;
//   · niente salvataggio automatico e niente chiusura del verbale da qui (paletti dell'utente).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const radice = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(radice, 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(radice, 'veste-v2.js'), 'utf8');
const wf = fs.readFileSync(path.join(radice, '.github', 'workflows', 'deploy-pages.yml'), 'utf8');

/* ── agganci ── */
assert.ok(/function navTo\(view\)\{[\s\S]{0,500}if\(window\.vesteV2\)\{const _v2=window\.vesteV2\.prima\(view\);if\(_v2\)view=_v2\}/.test(html), 'navTo deve chiedere alla veste la pagina di destinazione, solo se la veste c’è');
assert.ok(/if\(window\.vesteV2\)\{for\(const _v of\(window\.vesteV2\.dopo\(view\)\|\|\[\]\)\)\{/.test(html), 'navTo deve mostrare le pagine in più che la veste chiede');
assert.ok(/<script src="veste-v2\.js\?v=\d+"><\/script>/.test(html), 'manca lo script della veste');
assert.ok(/ veste-v2\.js /.test(wf) && /- 'veste-v2\.js'/.test(wf), 'veste-v2.js deve stare nell’elenco dei file pubblicati e in quello che fa partire la pubblicazione');

/* ── un finto browser, quanto basta per chiamare prima() e dopo() ── */
function ambiente({ email, viewer, veste, direttore, presidenza, coord, come }) {
  const archivio = (iniziale) => { const m = new Map(Object.entries(iniziale || {})); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const classi = new Set();
  const finto = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, appendChild() {}, insertBefore() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, firstChild: null, childNodes: [] });
  const document = { body: { classList: { add: (c) => classi.add(c), remove: (c) => classi.delete(c), toggle: (c, si) => (si ? classi.add(c) : classi.delete(c)), contains: (c) => classi.has(c) }, dataset: {} },
    head: finto(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: finto, addEventListener() {} };
  const window = { S: { user: email ? { email } : null, viewer: !!viewer, direttore: !!direttore, presidenza: !!presidenza }, __isCoordPage: !!coord };
  const localStorage_ = archivio(veste === false ? { 'gv-veste': 'classica' } : veste ? { 'gv-veste': 'v2' } : {});
  new Function('window', 'document', 'localStorage', 'sessionStorage', 'location', 'MutationObserver', js)(window, document, localStorage_, archivio(come ? { 'gv-v2-ruolo': come } : {}), { reload() {} }, undefined);
  return { v2: window.vesteV2, classi, ls: localStorage_ };
}

/* ── spenta solo senza nessuno collegato ── */
for (const caso of [
  { email: null, che: 'nessuno collegato' },
]) {
  const a = ambiente(caso);
  assert.strictEqual(a.v2.accesa(), false, caso.che + ': la veste non deve risultare accesa');
  assert.strictEqual(a.v2.prima('dashboard'), null, caso.che + ': la pagina di destinazione non deve cambiare');
  assert.deepStrictEqual(a.v2.dopo('dashboard'), [], caso.che + ': nessuna pagina in più');
  assert.ok(!a.classi.has('v2'), caso.che + ': la pagina non deve prendere la veste');
}

/* ── accesa per tutti, ognuno col SUO ruolo vero e la sua pagina di apertura ── */
for (const caso of [
  { email: 'franco.caon@did.formedilpadova.it', ruolo: 'tecnico', apre: 'dashboard', che: 'un tecnico' },
  { email: 'franco.caon@did.formedilpadova.it', veste: true, ruolo: 'tecnico', apre: 'dashboard', che: 'un tecnico col vecchio valore nel browser' },
  // (04/10/2026) chi aveva scelto la veste di prima la trova comunque accesa
  { email: 'cptpd@did.formedilpadova.it', veste: false, ruolo: 'segreteria', apre: 'segreteria', che: 'la segreteria che aveva scelto la veste di prima' },
  { email: 'franco.caon@did.formedilpadova.it', veste: false, ruolo: 'tecnico', apre: 'dashboard', che: 'un tecnico che aveva scelto la veste di prima' },
  { email: 'direttore@example.it', veste: false, viewer: true, direttore: true, ruolo: 'direttore', apre: 'direzione', che: 'il Direttore che aveva scelto la veste di prima' },
  { email: 'nicola.demarco@did.formedilpadova.it', coord: true, ruolo: 'coordinatore', apre: 'dashboard', che: 'il coordinatore' },
  { email: 'direttore@example.it', viewer: true, direttore: true, ruolo: 'direttore', apre: 'direzione', che: 'il Direttore' },
  { email: 'presidente@example.it', viewer: true, presidenza: true, ruolo: 'presidenza', apre: 'direzione', che: 'la Presidenza' },
  { email: 'consigliere@example.it', viewer: true, ruolo: 'consigliere', apre: 'dashboard', che: 'un consigliere' },
  { email: 'cptpd@did.formedilpadova.it', ruolo: 'segreteria', apre: 'segreteria', che: 'la segreteria' },
  // il ruolo scritto nel browser («Vedi come…») vale solo per la segreteria: nessun altro può darsi un ruolo
  { email: 'franco.caon@did.formedilpadova.it', come: 'direttore', ruolo: 'tecnico', apre: 'dashboard', che: 'un tecnico che si scrive «direttore» nel browser' },
  { email: 'consigliere@example.it', viewer: true, come: 'segreteria', ruolo: 'consigliere', apre: 'dashboard', che: 'un consigliere che si scrive «segreteria» nel browser' },
  { email: 'cptpd@did.formedilpadova.it', viewer: true, come: 'tecnico', ruolo: 'consigliere', apre: 'dashboard', che: 'l’e-mail della segreteria entrata in sola lettura' },
]) {
  const a = ambiente(caso);
  assert.strictEqual(a.v2.accesa(), true, caso.che + ': la veste è accesa');
  assert.strictEqual(a.v2.ruolo(), caso.ruolo, caso.che + ': ruolo');
  assert.strictEqual(a.v2.simula(), false, caso.che + ': non sta guardando la pagina di un altro');
  assert.strictEqual(a.v2.prima('dashboard'), caso.apre, caso.che + ': pagina di apertura');
  assert.ok(a.classi.has('v2'), caso.che + ': la pagina prende la veste');
  // (21/10/2026) il bollino rosso del LOG ERRORI: solo la segreteria vera, non chi entra con la sua e-mail in sola lettura
  assert.strictEqual(a.classi.has('diag-ok'), caso.ruolo === 'segreteria', caso.che + ': bollino del log errori');
  assert.strictEqual(a.ls.getItem('gv-veste'), null, caso.che + ': la vecchia scelta nel browser si cancella');
}
// la segreteria che guarda «come Direttore»: vede quel menu, e la pagina Direzione sa che è un'anteprima (niente pulsanti)
const sim = ambiente({ email: 'cptpd@did.formedilpadova.it', come: 'direttore' });
assert.strictEqual(sim.v2.ruolo(), 'direttore'); assert.strictEqual(sim.v2.ruoloVero(), 'segreteria'); assert.strictEqual(sim.v2.simula(), true);
assert.ok(js.includes("if (!eSegreteria()) { if (el) el.remove(); return; }   // la barra è della sola segreteria"), '«Vedi come…» è della sola segreteria');
assert.ok(html.includes('window.__isCoordPage=isCoordPage'), 'all’accesso l’app deve dire alla veste chi è coordinatore');
// (04/10/2026, deciso dall'utente) una veste sola: niente pulsante per tornare indietro e niente codice per farlo
assert.ok(!js.includes("'↩ Veste di prima'") && !js.includes("'classica' : 'v2'") && !/function (spegni|menuComEra|verbaleComEra|pulsante)\(/.test(js), 'la veste di prima non deve tornare: né pulsante né codice di ritorno');
// telefono, solo tecnico: i riquadri delle azioni sopra i rientri
assert.ok(js.includes('body.v2[data-v2-ruolo="tecnico"] #v2-azioni{order:2}') && js.includes('body.v2[data-v2-ruolo="tecnico"] #v2-rientri{order:3}') && js.includes('body.v2[data-v2-ruolo="tecnico"] #v2-bozze{order:1}'), 'sul telefono del tecnico: bozze, azioni, rientri');
assert.ok(js.indexOf('body.v2[data-v2-ruolo="tecnico"] #v2-azioni{order:2}') > js.indexOf('@media(max-width:720px){'), 'lo spostamento vale solo sul telefono');
// (21/10/2026, chiesto dall'utente) lo stesso ordine per la segreteria: i pulsanti da Segnala cantiere a Documenti prima dei rientri
assert.ok(js.includes('body.v2[data-v2-ruolo="segreteria"] #v2-azioni{order:2}') && js.includes('body.v2[data-v2-ruolo="segreteria"] #v2-rientri{order:3}') && js.includes('body.v2[data-v2-ruolo="segreteria"] #v2-oggi .v2-c2{display:contents}'), 'sul telefono della segreteria: azioni prima dei rientri');
assert.ok(js.indexOf('body.v2[data-v2-ruolo="segreteria"] #v2-azioni{order:2}') > js.indexOf('@media(max-width:720px){'), 'anche per la segreteria solo sul telefono');
// (21/10/2026, chiesto dall'utente) il bollino rosso del LOG ERRORI solo alla segreteria
assert.ok(js.includes("document.body.classList.toggle('diag-ok', eSegreteria());"), 'la veste deve accendere il bollino solo alla segreteria');
assert.ok(html.includes('<button id="diag-btn"') && html.includes('#diag-btn{display:none!important}body.diag-ok #diag-btn{display:block!important}'), 'il bollino deve essere spento per chi non è segreteria');
assert.ok(html.includes('body:not(.diag-ok) #diag-panel{display:none!important}'), 'il pannello non deve aprirsi da solo agli altri');
// (21/10/2026, chiesto dall'utente) menu della segreteria sul telefono: Oggi, Chat, Ufficio, Documenti, poi le altre
{
  const ord = (v) => { const pre = 'body.v2[data-v2-ruolo="segreteria"] nav button[data-view="' + v + '"]{order:'; const a = js.indexOf(pre); if (a < 0) return null; const m = /^(\d+)!important\}/.exec(js.slice(a + pre.length)); return m ? Number(m[1]) : null; };
  const prime = ['dashboard', 'chat', 'segreteria', 'documenti'].map(ord);
  const altre = ['form', 'lista', 'cantieri', 'rubrica', 'statistiche'].map(ord);
  assert.deepStrictEqual(prime, [0, 1, 2, 3], 'menu della segreteria sul telefono: Oggi, Chat, Ufficio, Documenti in testa');
  assert.ok(altre.every((n) => n !== null && n > 3), 'menu della segreteria sul telefono: le altre pagine dopo');
  assert.ok(js.indexOf('nav button[data-view="chat"]{order:1!important}') > js.indexOf('@media(max-width:720px){'), 'il nuovo ordine del menu vale solo sul telefono');
}

/* ── accesa dalla segreteria ── */
const s = ambiente({ email: 'CPTPD@did.formedilpadova.it', veste: true });
assert.strictEqual(s.v2.accesa(), true);
assert.strictEqual(s.v2.prima('dashboard'), 'segreteria', 'la segreteria apre su Ufficio');
assert.ok(s.classi.has('v2'));
assert.strictEqual(s.v2.prima('dashboard'), null, 'la pagina di apertura si sceglie una volta sola: poi «Oggi» è «Oggi»');
assert.deepStrictEqual(s.v2.dopo('dashboard'), ['dati:scadenze', 'dati:incarichi'], '«Oggi» chiede i dati di rientri e incarichi (le pagine restano a sé: non si mostrano sotto)');
s.v2.pronto('scadenze', { urgenti: [], prossime: [], tecMap: {} });
assert.deepStrictEqual(s.v2.dopo('dashboard'), ['dati:incarichi'], 'lo scadenzario, che legge tutte le visite, non si rifà a ogni clic');
assert.deepStrictEqual(s.v2.dopo('lista'), []);

/* ── menu e apertura per ruolo, come decisi dall'utente ── */
const R = s.v2.RUOLI;
assert.deepStrictEqual(Object.keys(R), ['segreteria', 'tecnico', 'coordinatore', 'docente', 'direttore', 'presidenza', 'consigliere'], 'i ruoli della veste (docente dal 13/10/2026)');
assert.strictEqual(R.segreteria.apre, 'segreteria');
assert.strictEqual(R.tecnico.apre, 'dashboard'); assert.strictEqual(R.coordinatore.apre, 'dashboard');
assert.strictEqual(R.direttore.apre, 'direzione', 'il Direttore apre su Direzione');
assert.strictEqual(R.presidenza.apre, 'direzione', 'la Presidenza apre sulla sua pagina');
assert.strictEqual(R.consigliere.apre, 'dashboard', 'i consiglieri aprono sulla Mappa (corretto dall’utente il 03/10/2026)');
// (03/11/2026, chiesto dall'utente) in più i Corsi in programma della Scuola, che sono di tutti; il calendario d'ufficio no
assert.deepStrictEqual(R.consigliere.menu, ['dashboard', 'statistiche', 'corsi'], 'il consigliere vede Mappa, Statistiche e Corsi in programma: niente calendario');
// NEL MENU STANNO SOLO LE PAGINE (deciso dall'utente la sera del 03/10/2026, dopo aver provato la tendina e le voci-azione)
for (const k of Object.keys(R)) assert.ok(R[k].menu.every((v) => v === '|' || html.includes('data-view="' + v + '"')), k + ': nel menu solo voci che sono pagine');
assert.ok(!js.includes('Altre app ▾') && !js.includes('function altreApp') && !js.includes('function vociAzione'), 'né tendina «Altre app» né voci-azione nel menu');
// Asseverazione (blu, solo per chi l'aveva) e Servizi CPT (verde) sono riquadri di «Oggi»
assert.ok(js.includes("['btn-servizi-cpt', '↗', 'Servizi CPT', 'v2-verde'], ['nav-assev', '✅', 'Asseverazione', 'v2-blu']"), 'Servizi CPT verde e Asseverazione blu fra i riquadri di «Oggi»');
assert.ok(js.includes("#v2-azioni button.v2-verde{background:#95C22F") && js.includes("#v2-azioni button.v2-blu{background:#2563eb"), 'i colori sono quelli dei pulsanti di sempre');
assert.ok(js.includes("['btn-segnala-dash', '📍', 'Segnala cantiere', 'v2-arancio']") && js.includes("#v2-azioni button.v2-arancio{background:#e7500f"), '«Segnala cantiere» è arancione pieno, come il pulsante di prima');
assert.ok(js.includes("if (o.dataset.v2Mostra !== undefined) return o.dataset.v2Mostra !== 'none';"), 'l’Asseverazione compare solo a chi è asseveratore: si guarda com’era il pulsante prima della veste');
// in «Vedi come…» conta il tecnico guardato, non la segreteria che guarda (l'utente vedeva il riquadro blu anche per un non asseveratore)
assert.ok(js.includes("if (simula() && lista) return ruolo() !== 'tecnico' && ruolo() !== 'coordinatore' ? false : lista.includes(diChi().email);") && html.includes(';window.__assevEmails=ASSEV_EMAILS'), 'in «Vedi come…» il riquadro Asseverazione segue il tecnico guardato');
// (01/12/2026) per chi entra decide l'elenco degli asseveratori, non lo stato del pulsante visto dal primo menu: la chat del
// team ridisegna il menu appena c'è l'accesso, e per i tecnici il pulsante risultava ancora nascosto (non lo vedevano più)
assert.ok(js.includes("if (lista && !S().viewer && !S().docente) return lista.includes(email());"), 'il riquadro Asseverazione lo decide l’elenco degli asseveratori');
assert.ok(js.indexOf("if (lista && !S().viewer && !S().docente) return lista.includes(email());") < js.indexOf("if (o.dataset.v2Mostra !== undefined) return o.dataset.v2Mostra !== 'none';"), 'e viene prima dello stato ricordato dal menu');
{
  /* la prova vera: il menu disegnato quando il pulsante era ancora nascosto non deve più togliere il riquadro */
  const n0 = js.indexOf('const azioneVisibile = (id) => {');
  const n1 = js.indexOf('function azioniDisegna()', n0);
  const corpo = js.slice(n0, n1).replace('const azioneVisibile =', 'azioneVisibile =');
  const pulsante = { dataset: { v2Mostra: 'none' }, style: { display: 'none' } };
  const c = { window: { __assevEmails: ['tommaso.visentini@did.formedilpadova.it'] }, $: () => pulsante, simula: () => false, ruolo: () => 'tecnico', diChi: () => ({}), S: () => ({}), azioneVisibile: null };
  c.email = () => 'tommaso.visentini@did.formedilpadova.it';
  require('vm').runInNewContext(corpo, c);
  assert.strictEqual(c.azioneVisibile('nav-assev'), true, 'un asseveratore vede il riquadro anche se il menu se l’era ricordato nascosto');
  c.email = () => 'altro.tecnico@did.formedilpadova.it';
  assert.strictEqual(c.azioneVisibile('nav-assev'), false, 'chi non è asseveratore non lo vede');
}
assert.ok(js.includes("azioniDisegna();   // anche quando in «Vedi come…» si cambia il tecnico guardato"), 'cambiando il tecnico guardato i riquadri si rifanno');
assert.ok(html.includes('id="nav-assev"'), 'il riquadro preme il pulsante di sempre');
// per chi è di sola lettura i tre pulsanti stanno sulla pagina: sulla Mappa quelli di sempre, in Direzione/Presidenza tre uguali
assert.ok(js.includes('body.v2:not(.viewer-mode) #dash-segnala-wrap,') && !js.includes('body.v2 #dash-segnala-wrap'), 'sulla Mappa di chi è di sola lettura la riga di pulsanti di sempre resta');
for (const id of ['btn-segnala-dash', 'btn-qr-servizi', 'btn-servizi-cpt']) assert.ok(html.includes('id="' + id + '"') && js.includes("preme: '" + id + "'"), 'il pulsante della pagina Direzione deve premere quello di sempre: ' + id);
assert.ok(js.includes("if (!RUOLI[ruolo()].lettura) { if (el) el.remove(); return; }") && js.includes("if (view === 'direzione') { pulsantiDirezione(); postoNotifiche(view); }"), 'i tre pulsanti compaiono sulla pagina Direzione/Presidenza, solo per chi è di sola lettura');
// (04/10/2026) il riquadro 🔔 delle notifiche anche per Direttore, Presidenza e consiglieri, in cima alla pagina con cui aprono
assert.ok(/function postoNotifiche\(view\)/.test(js) && js.includes("if (view === 'dashboard' && r.lettura) postoNotifiche(view);") && !html.includes('body.viewer-mode #dash-notifiche'), 'le notifiche non devono sparire a chi è di sola lettura');
// il calendario «Prossimi appuntamenti» è del solo Direttore (deciso dall'utente il 03/10/2026)
assert.ok(R.direttore.menu.includes('appuntamenti'), 'il Direttore vede il calendario');
for (const k of ['presidenza', 'consigliere', 'tecnico', 'coordinatore', 'segreteria']) assert.ok(!R[k].menu.includes('appuntamenti'), k + ' non deve vedere il calendario');
assert.ok(html.includes("(v==='appuntamenti'&&S.direttore)"), 'nell’app di oggi la voce «Prossimi appuntamenti» si mostra al solo Direttore');
assert.ok(html.includes("if(view==='appuntamenti'&&S.viewer&&!S.direttore)view='dashboard'"), 'chi è di sola lettura e non è il Direttore non arriva al calendario');
for (const k of ['direttore', 'presidenza', 'consigliere']) {
  assert.ok(R[k].lettura, k + ' è di sola lettura');
  for (const no of ['form', 'lista', 'cantieri', 'rubrica', 'segreteria', 'admin', 'incarichi', 'scadenze']) assert.ok(!R[k].menu.includes(no), k + ' non deve avere «' + no + '» nel menu');
}
assert.ok(!R.tecnico.menu.includes('segreteria') && !R.tecnico.menu.includes('admin'), 'il tecnico non vede Ufficio né Coordinamento');
assert.ok(R.coordinatore.menu.includes('admin') && !R.coordinatore.menu.includes('segreteria'));
assert.ok(R.segreteria.menu.includes('segreteria'));
for (const k of ['segreteria', 'tecnico', 'coordinatore']) assert.deepStrictEqual(R[k].menu.slice(0, 3), ['dashboard', 'form', 'lista'], '«Nuova visita» sta subito dopo «Oggi», prima di «Visite» (corretto dall’utente il 03/10/2026)');

/* ── Ufficio: i gruppi coprono tutti gli strumenti della pagina Segreteria; ciò che non rientra va in «Altro» ── */
const sezione = html.slice(html.indexOf('<section id="view-segreteria"'), html.indexOf('</section>', html.indexOf('<section id="view-segreteria"')));
const titoli = [...sezione.matchAll(/adm-section-title">([^<]+)</g)].map((m) => m[1].replace(/&[a-z0-9#]+;/gi, ' '));
assert.ok(titoli.length >= 13, 'mi aspetto almeno 13 strumenti nella pagina Segreteria, ne trovo ' + titoli.length);
const gruppo = (t) => (s.v2.GRUPPI.find((g) => g.titoli.some((c) => t.includes(c))) || { k: 'altro' }).k;
const fuori = titoli.filter((t) => gruppo(t) === 'altro');
assert.deepStrictEqual(fuori, [], 'strumenti senza gruppo (finirebbero in «Altro»): ' + fuori.join(' | '));
assert.ok(/data-g="altro"/.test(js) && /ciò che non rientra in un gruppo non sparisce/.test(js), 'uno strumento nuovo senza gruppo deve restare raggiungibile da «Altro»');

/* ── paletti dell'utente: da qui non si salva e non si chiude niente ── */
for (const [re, che] of [[/saveVisita/, 'salvare il verbale'], [/chiudi_verbale/, 'chiudere il verbale'], [/\.(insert|update|upsert|delete)\(/, 'scrivere nel database'], [/setInterval/, 'fare qualcosa a tempo']]) {
  assert.ok(!re.test(js), 'la veste non deve ' + che);
}
assert.ok(/non letto/.test(js), 'un conteggio non riuscito si dice: mai uno zero al posto di un errore');
assert.strictEqual(s.v2.esercizi().length, 2);

/* ── «Oggi»: gli incarichi stanno in cima, subito dopo le bozze (chiesto dall'utente: sotto tutto il resto non li vedrebbe nessuno) ── */
// «Oggi» è il riepilogo del prototipo: bozze, rientri scaduti, incarichi; azioni, obiettivo, avvisi (chiesto dall'utente con la schermata del prototipo)
assert.ok(/id="v2-bozze"><\/div><div id="v2-rientri"><\/div><div id="v2-incarichi"><\/div>/.test(js), 'colonna principale di «Oggi»: bozze, rientri, incarichi');
assert.ok(/id="v2-azioni"><\/div><div id="v2-posto-obiettivo"><\/div><div id="v2-posto-avvisi"><\/div>/.test(js), 'colonna laterale di «Oggi»: azioni, obiettivo, avvisi');
// rientri e incarichi li calcolano le funzioni di sempre, e la veste riceve il risultato
// (21/10/2026) passano da unGiro (un-giro.js): se lo stesso caricamento è già in corso si aspetta quello (test/un-giro.test.cjs)
assert.ok(html.includes("unGiro('scadenze-oggi',loadScadenze,0).then(()=>window.vesteV2.pronto('scadenze',_scadErrore?null:_scadData))") && html.includes("unGiro('incarichi',loadIncarichi,15000).then(()=>window.vesteV2.pronto('incarichi',_incErrore?null:_incCache))"), 'i dati di «Oggi» devono venire da loadScadenze e loadIncarichi, e una lettura fallita deve arrivare come fallita');
assert.ok(js.includes('Non sono riuscito a leggere i rientri') && js.includes('Non sono riuscito a leggere gli incarichi'), 'una lettura fallita si dice: mai «nessun rientro» o «nessun incarico» al posto di un errore');
assert.ok(js.includes('window.chiediNuovaVisitaRitorno(') && js.includes('window.incNuovaVisita('), '«Avvia visita» deve usare le funzioni di sempre');
assert.ok(js.includes("data-v2-mio=\"${suo ? 1 : 0}\"") && js.includes("b.dataset.v2Mio === '1'"), 'l’incarico si accetta solo se è di chi preme');
assert.ok(!/#dash-map-card\{display:none\}/.test(js), 'la mappa dei cantieri in monitoraggio resta in «Oggi» (corretto dall’utente il 03/10/2026)');
// gli incarichi del tecnico: pagina a sé e voce nel menu, col numero che lampeggia (corretto dall'utente il 03/10/2026)
for (const k of ['tecnico', 'coordinatore']) assert.ok(R[k].menu.includes('incarichi') && R[k].menu.includes('scadenze') && R[k].menu.indexOf('scadenze') < R[k].menu.indexOf('incarichi'), k + ' deve avere «Scadenze» e «Incarichi» nel menu, in quest’ordine');
assert.ok(!js.includes('#view-incarichi{order') && !js.includes('#view-scadenze{order'), 'incarichi e scadenze non stanno più dentro «Oggi»');

/* ── «Vedi come: Presidenza»: solo ciò che è della Presidenza (nell'app vera lo fa il database) ── */
const dir = fs.readFileSync(path.join(radice, 'direzione.js'), 'utf8');
// (15/10/2026) per il Direttore valgono anche le questioni aperte da lui (dirEmail); per la Presidenza solo le sue
assert.ok(/if \(modo === 'direzione' && come\(\)\) \{[\s\S]{0,700}?righe = righe\.filter\(\(r\) => r\.decisore === come\(\) \|\| \(dirEmail && String\(r\.aperta_da \|\| ''\)\.toLowerCase\(\) === dirEmail\)\);\s+if \(come\(\) === 'presidenza'\) auto = \{ autorizzazioni: \[\], critici: \[\] \};/.test(dir)
  && /let dirEmail = '';\s+if \(come\(\) === 'direttore'\)/.test(dir), 'nell’anteprima il registro deve mostrare le sole questioni del ruolo guardato, e alla Presidenza niente autorizzazioni né conferme del Direttore');
assert.ok(/const anteprima = modo === 'direzione' && !!come\(\);/.test(dir) && /const gestisce = !anteprima && \(R\.coord \|\| R\.segr\);/.test(dir), 'nell’anteprima non si mostrano i pulsanti di un altro ruolo');
assert.ok(/if \(!v \|\| !v\.simula \|\| !v\.simula\(\)\) return null;/.test(dir), 'fuori da «Vedi come…» «come» deve essere vuoto: il Direttore e la Presidenza veri hanno la pagina intera, coi pulsanti');
const fn = dir.match(/function criticiDemandati\(casi, eventi, chi\) \{[\s\S]*?\r?\n  \}/);
assert.ok(fn, 'non trovo criticiDemandati in direzione.js');
const criticiDemandati = Function(fn[0] + '; return criticiDemandati')();
const casi = [{ id: 1, stato: 'aperto', impresa_nome: 'A', cantiere_desc: 'via 1', data_evento: '2026-09-20' }, { id: 2, stato: 'aperto', impresa_nome: 'B', cantiere_desc: 'via 2', data_evento: '2026-09-25' },
  { id: 3, stato: 'chiuso', impresa_nome: 'C' }, { id: 4, stato: 'aperto', impresa_nome: 'D' }];
const eventi = [
  { critico_id: 1, tipo: 'demandata', dati: { chi: 'direttore' }, created_at: '2026-09-21T08:00:00Z' },                 // solo al Direttore
  { critico_id: 2, tipo: 'demandata', dati: { chi: 'direttore' }, created_at: '2026-09-26T08:00:00Z' },
  { critico_id: 2, tipo: 'autorizzazione_direttore', dati: {}, created_at: '2026-09-27T08:00:00Z' },                     // il Direttore ha risposto
  { critico_id: 2, tipo: 'demandata', dati: { chi: 'presidenza' }, created_at: '2026-09-28T08:00:00Z' },                 // poi alla Presidenza
  { critico_id: 3, tipo: 'demandata', dati: { chi: 'presidenza' }, created_at: '2026-09-10T08:00:00Z' },                 // caso chiuso
  { critico_id: 4, tipo: 'demandata', dati: { chi: 'presidenza' }, created_at: '2026-09-11T08:00:00Z' },
  { critico_id: 4, tipo: 'decisione_organo', dati: {}, created_at: '2026-09-12T08:00:00Z' },                             // la Presidenza ha già deciso
];
assert.deepStrictEqual(criticiDemandati(casi, eventi, 'presidenza').map((c) => c.id), [2], 'alla Presidenza: solo il caso demandato a lei e non ancora deciso');
assert.deepStrictEqual(criticiDemandati(casi, eventi, 'direttore').map((c) => c.id), [1], 'al Direttore: solo il caso che aspetta lui');
assert.strictEqual(criticiDemandati(casi, eventi, 'presidenza')[0].dal, '2026-09-28');
assert.deepStrictEqual(criticiDemandati(casi, [], 'presidenza'), [], 'senza richieste, niente');

/* ── il verbale in tre momenti: i passi di oggi raggruppati (scelta dell'utente), stessi campi e stessi pulsanti ── */
const F = s.v2.FASI;
assert.deepStrictEqual(F[1].tabs, [1, 0], 'primo momento: cantiere e parte alta del passo «Visita»');
assert.deepStrictEqual(F[2].tabs, [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'secondo momento: persona presente, imprese, le dieci aree');
assert.deepStrictEqual(F[3].tabs, [13, 14, 15], 'terzo momento: note, foto, riepilogo');
const tutti = new Set([...F[1].tabs, ...F[2].tabs, ...F[3].tabs]);
for (let n = 0; n <= 15; n++) assert.ok(tutti.has(n), 'il passo ' + n + ' non sta in nessun momento: sparirebbe');
assert.strictEqual(s.v2.faseDi(1), 1); assert.strictEqual(s.v2.faseDi(2), 2); assert.strictEqual(s.v2.faseDi(12), 2); assert.strictEqual(s.v2.faseDi(13), 3); assert.strictEqual(s.v2.faseDi(15), 3);
assert.strictEqual(s.v2.faseDi(0), null, 'il passo «Visita» sta in due momenti: la parte alta nel primo, la persona presente nel secondo');
assert.ok(html.includes('if(window.vesteV2&&window.vesteV2.verso)window.vesteV2.verso(m.campo)'), 'chi porta a un campo mancante deve dire alla veste dove sta il campo');
assert.ok(js.includes("body.v2.v2-fase1 #view-form .v2-persona{display:none}") && js.includes("body.v2.v2-fase2 #view-form .v2-visita{display:none}"), 'la persona presente si vede nel secondo momento, il resto del passo nel primo');
// (04/10/2026) tolto: controllava il ritorno alla veste di prima, che non esiste più (una veste sola, deciso dall'utente)
// (04/10/2026) tolto: controllava il ritorno alla veste di prima, che non esiste più (una veste sola, deciso dall'utente)
// i passi si cambiano premendo il pulsante del passo di sempre: è lui che salva la check-list e disegna la pagina
assert.ok(/function premiPasso\(n\) \{ const b = document\.querySelector\('#tab-bar \.tab-btn\[data-ti="' \+ n \+ '"\]'\);[^}]*b\.click\(\)/.test(js), 'il cambio di passo deve passare dal pulsante dell’app');
for (const id of ['btn-bozza', 'btn-final']) assert.ok(html.includes('id="' + id + '"') && !js.includes(id), 'Bozza e Definitivo restano quelli di oggi: la veste non li tocca (' + id + ')');

/* ── «Oggi» per il tecnico: i SUOI rientri e incarichi, non quelli di tutti (corretto dall'utente il 03/10/2026) ── */
assert.ok(js.includes("if (!eSegreteria()) return Object.assign(mio, { tutti: false });"), 'un tecnico vero vede solo le sue righe');
assert.ok(js.includes("if (ruolo() === 'segreteria') return Object.assign(mio, { tutti: true });"), 'solo la segreteria, nella sua vista, vede quelle di tutti');
assert.ok(js.includes("tutti || String(v.tecnico_id) === String(mio)") && js.includes("(tutti || String(x.tecnico_email || '').toLowerCase() === io)"), 'rientri e incarichi si filtrano sul tecnico');
assert.ok(js.includes("visita && !chi.anteprima && (suo || tutti)"), 'guardando la pagina di un altro tecnico non si avvia una visita a suo nome');

/* ── primo momento come nel prototipo: incarichi a schede, cantieri vicini, tipologia a pulsanti ── */
// la tipologia di accesso: le quattro più usate, e NESSUNA già scelta (la tipologia nasce vuota, o proposta dall'incarico)
assert.deepStrictEqual(s.v2.TIPI_FREQUENTI, ['5', '7', '8', '12'], 'pulsanti: Programmata, Indicata dal CPT, Visite in serie, Progetto SPISAL');
for (const v of s.v2.TIPI_FREQUENTI) assert.ok(new RegExp('<select id="f-tipo"[\\s\\S]*?<option value="' + v + '">').test(html), 'la tipologia ' + v + ' deve esistere nella tendina di sempre');
assert.ok(js.includes("class=\"${scelta === v ? 'on' : ''}\"") && !/data-tipo="5" class="on"/.test(js), 'un pulsante è acceso solo se la tendina ha quel valore: niente «Programmata» già scelta');
assert.ok(js.includes("sel.dispatchEvent(new Event('change', { bubbles: true }));"), 'schede e pulsanti devono riempire il campo di sempre e avvisare l’app');
// i cantieri più vicini: funzione pura
const vicini = s.v2.piuVicini([{ cantiere_id: 'A', lat: 45.40, lng: 11.88 }, { cantiere_id: 'B', lat: 45.50, lng: 11.90 }, { cantiere_id: 'C', lat: null, lng: null }, { cantiere_id: 'D', lat: 45.41, lng: 11.87 }, { cantiere_id: 'E', lat: 45.90, lng: 12.2 }], 45.407, 11.876, 3);
assert.deepStrictEqual(vicini.map((c) => c.cantiere_id), ['D', 'A', 'B'], 'i tre più vicini, dal più vicino; chi non ha la posizione resta fuori');
assert.ok(vicini[0].km < 1 && vicini[2].km > 9 && vicini[2].km < 12, 'le distanze sono in chilometri');
assert.deepStrictEqual(s.v2.piuVicini([], 45, 11, 3), []);
assert.ok(js.includes("if (!e.target.closest('#v2-vicini-btn')) return;") && js.includes('navigator.geolocation.getCurrentPosition('), 'la posizione si chiede solo se si preme «Cantieri vicini a me»');
assert.ok(html.includes('window.__app={vSet,vGet,initForm,autoAccCant,renderCantCard,_useCantiereEsistente,'), 'la scheda di un cantiere vicino deve sceglierlo con la funzione di sempre');
// (04/10/2026) tolto: controllava il ritorno alla veste di prima, che non esiste più (una veste sola, deciso dall'utente)

/* ── secondo momento: righe che si aprono, col riepilogo dell'area ── */
const ar = s.v2.areaRiepilogo;
assert.deepStrictEqual(ar({ voci: 3, fatte: 0, ncp: 0, ncm: 0, oss: 0 }), { testo: 'da compilare', classe: '', stato: '' });
assert.deepStrictEqual(ar({ voci: 3, fatte: 3, ncp: 0, ncm: 0, oss: 0 }), { testo: '3 di 3', classe: '', stato: 'completa' });
assert.deepStrictEqual(ar({ voci: 5, fatte: 2, ncp: 0, ncm: 1, oss: 1 }), { testo: '2 di 5 · 1 NC− · 1 OSS', classe: 'ncm', stato: 'parziale' });
assert.strictEqual(ar({ voci: 5, fatte: 5, ncp: 1, ncm: 2, oss: 0 }).classe, 'ncp', 'con una NC+ il riepilogo è rosso');
assert.strictEqual(ar({ voci: 0, fatte: 0, ncp: 0, ncm: 0, oss: 0 }).testo, '', 'un’area senza voci non dice «da compilare»');
assert.ok(js.includes('const RIGHE2 = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];'), 'le righe del secondo momento: persona presente, imprese, le dieci aree');
assert.ok(js.includes("vaiFase(2, n);") && js.includes("function vaiFase(f, tab) { _fase = f; document.body.classList.remove('v2-area-chiusa'); premiPasso("), 'la riga apre la pagina di sempre premendo il pulsante del passo, e andando avanti una riga chiusa si riapre');
// (04/10/2026) tolto: controllava il ritorno alla veste di prima, che non esiste più (una veste sola, deciso dall'utente)

/* ── terzo momento: una pagina sola, con «Prima di chiudere» ── */
assert.ok(js.includes('body.v2.v2-fase3 #view-form .tab-content[data-tab="13"]{display:block') && js.includes('body.v2.v2-fase3 #view-form .tab-content[data-tab="15"]{display:block'), 'note, foto e riepilogo stanno insieme sullo schermo');
assert.ok(js.includes("if (!_fase3) { _fase3 = true; [13, 14, 15].forEach((n) => premiPasso(n)); }"), 'entrando nel terzo momento si aprono i tre passi di sempre, così l’app li prepara');
// l'elenco aiuta, non decide: i suoi nomi sono quelli di verbale_mancanze, e il controllo vero resta al database
const sqlVc = ['2026_10_03_verbale_completo.sql', '2026_10_08_verbale_mancanze_osservazioni.sql']
  .map((f) => fs.readFileSync(path.join(radice, 'supabase', 'sql', f), 'utf8')).join('\n');
const req = s.v2.requisiti();
assert.ok(req.length >= 12, 'mi aspetto almeno dodici voci in «Prima di chiudere»');
for (const r of req) if (r.cosa !== 'cantiere') assert.ok(sqlVc.includes("'cosa','" + r.cosa + "'"), 'la voce «' + r.cosa + '» non esiste in verbale_mancanze: le due liste devono parlare la stessa lingua');
assert.ok(req.every((r) => r.ok === false || r.ok === true) && req.filter((r) => r.ok).length <= 1, 'a maschera vuota non deve risultare a posto quasi niente');
assert.ok(js.includes('il controllo vero lo fa il gestionale quando premi «Definitivo»'), 'l’elenco deve dire che non è lui a decidere');

/* ── telefono: menu in basso e tabelle come schede; pillole che premono i filtri di sempre ── */
assert.ok(!/body\.v2 nav\{position:fixed/.test(js), 'sul telefono il menu resta in alto, per tutti (deciso dall’utente dopo averlo provato in basso)');
assert.ok(js.includes("body.v2 .v2-schede td::before{content:attr(data-l);"), 'sul telefono ogni cella porta il nome della sua colonna');
assert.strictEqual(s.v2.gruppoStat('IPC per n° accesso al cantiere'), 'rischio');
assert.strictEqual(s.v2.gruppoStat('Tipologia di visita'), 'attivita');
assert.strictEqual(s.v2.gruppoStat('Tipologia di opera'), 'territorio');
assert.strictEqual(s.v2.gruppoStat('Qualcosa di nuovo'), '', 'un grafico senza gruppo resta sempre visibile');
const stat = html.slice(html.indexOf('<section id="view-statistiche"'), html.indexOf('<section id="view-committenti"'));
const grafici = [...stat.matchAll(/<div class="card[^>]*>\s*<h3[^>]*>([^<]+)/g)].map((m) => m[1]);
assert.ok(grafici.length >= 16, 'mi aspetto almeno 16 grafici nelle Statistiche');
const senzaGruppo = grafici.filter((g) => !s.v2.gruppoStat(g));
assert.deepStrictEqual(senzaGruppo, [], 'grafici senza gruppo (resterebbero sempre in vista): ' + senzaGruppo.join(' | '));
assert.ok(js.includes("sel.value = v; const c = $('btn-cerca'); if (c) c.click();") && js.includes("sel.dispatchEvent(new Event('change')); pilloleRubrica();"), 'le pillole di Visite e Rubrica devono premere i filtri di sempre');

/* ── testi leggibili in Ufficio e Coordinamento, che nascevano su fondo scuro (chiesto dall'utente) ── */
const L = s.v2.luminanza, C = s.v2.contrasto;
assert.ok(Math.abs(L('rgb(255, 255, 255)').l - 1) < 1e-9 && L('rgb(0, 0, 0)').l === 0);
assert.strictEqual(L('rgba(255, 255, 255, 0.05)').a, 0.05, 'un fondo quasi trasparente non conta: si guarda quello sotto');
assert.strictEqual(L('transparent'), null);
assert.ok(C(L('rgb(255,255,255)').l, 1) < 3, 'bianco su bianco non si legge');
assert.ok(C(L('rgba(255, 255, 255, 0.7)').l, 1) < 3, 'un testo chiaro su fondo chiaro non si legge');
assert.ok(C(L('rgb(61, 66, 73)').l, 1) > 7, 'il colore con cui si scurisce si legge bene sul bianco');
assert.ok(C(L('rgb(255,255,255)').l, L('rgb(231, 80, 15)').l) >= 3, 'il bianco sui pulsanti arancioni si legge: non va toccato');
assert.ok(js.includes("if (fondo > 0.5 && contrasto(testo.l, fondo) < 3) { el.classList.add('v2-scuro'); n++; }"), 'si scurisce solo ciò che sta su fondo chiaro e non si legge');
assert.ok(js.includes("new MutationObserver(rifai).observe(zona, { childList: true, subtree: true"), 'gli elenchi che arrivano dopo aver premuto un pulsante vanno controllati anche loro');
assert.ok(js.includes("leggibileIn('view-segreteria')") && js.includes("leggibileIn('view-admin')"), 'il controllo vale per Ufficio e per Coordinamento');

/* ── persona fisica / giuridica: due pulsanti come pubblico / privato (solo aspetto) ── */
assert.ok(js.includes('body.v2 .sogg-toggle label span{display:block;padding:5px 13px;border-radius:20px;border:2px solid var(--border)') && js.includes('body.v2 .sogg-toggle input[type=radio]:checked+span{border-color:var(--grey);background:var(--grey);color:#fff}'), 'i due pulsanti devono avere la stessa forma di «Pubblico / Privato»');
assert.ok(html.includes('.tipo-chip span{display:block;padding:5px 13px;border-radius:20px;border:2px solid var(--border)'), 'se cambia la forma di «Pubblico / Privato» va cambiata anche questa');
assert.ok(html.includes('name="comm-sogg" id="comm-radio-pf" value="PF" checked') && html.includes('name="mc-sogg" id="mc-sogg-pf" value="PF" checked'), 'i campi restano quelli di sempre, nel verbale e nella scheda del cantiere');

/* ── «Cantieri vicini a me» solo su telefono e tablet, con la stessa regola di mappa.js ── */
const mappaJs = fs.readFileSync(path.join(radice, 'mappa.js'), 'utf8');
assert.ok(js.includes('#v2-vicini{display:none;margin:0 0 12px}') && js.includes('@media (max-width:1024px),(pointer:coarse){#v2-vicini{display:block}}'), 'sul PC il pulsante dei cantieri vicini non si deve vedere');
assert.ok(mappaJs.includes("'(max-width: 1024px), (pointer: coarse)'"), 'la regola «telefono o tablet» deve restare la stessa di mappa.js: se cambia lì va cambiata anche nella veste');

// il riquadro degli incarichi tiene il nome che i tecnici conoscono e che sta nel manuale
assert.ok(js.includes('>Parti da un tuo incarico</div>') && !js.includes('>Perché sei qui</div>'), 'il titolo delle schede degli incarichi è «Parti da un tuo incarico»');

/* ── (04/10/2026) la Scrivania non lancia gli otto conteggi tutti insieme ──
   Alle 20:40 otto letture in parallelo, insieme al resto, hanno saturato il database e sono andate in timeout.
   Si prova la funzione vera, non solo il testo: al massimo due lavori aperti, risultati nell'ordine dell'elenco. */
{
  const corpo = js.match(/async function aScaglioni\(lavori, quanti\) \{[\s\S]*?\n  \}/);
  assert.ok(corpo, 'manca aScaglioni in veste-v2.js');
  const aScaglioni = new Function('return (' + corpo[0] + ')')();
  const scr = js.match(/async function scrivania\(\) \{[\s\S]*?\n  \}/)[0];
  assert.ok(/= await aScaglioni\(\[[\s\S]*\], 2\);/.test(scr) && !/Promise\.all/.test(scr), 'i conteggi della Scrivania partono a scaglioni di due, non con Promise.all');
  // (21/10/2026) i due conteggi di «Qualità dati» passano da ricordato(): restano 10 minuti (test/un-giro.test.cjs)
  assert.strictEqual((scr.match(/^\s+\(\) => (conta|ricordato)\(/gm) || []).length, 8, 'ogni conteggio è una funzione che parte quando c’è posto');
  let aperti = 0, massimo = 0;
  const lavoro = (v, ms) => async () => { aperti++; massimo = Math.max(massimo, aperti); await new Promise((r) => setTimeout(r, ms)); aperti--; return v; };
  aScaglioni([lavoro('a', 30), lavoro('b', 5), lavoro('c', 10), lavoro('d', 1), lavoro('e', 20)], 2).then((esiti) => {
    assert.deepStrictEqual(esiti, ['a', 'b', 'c', 'd', 'e'], 'i risultati restano nell’ordine dell’elenco');
    assert.strictEqual(massimo, 2, 'mai più di due letture aperte insieme');
    console.log('veste-v2: ok');
  }).catch((e) => { console.error(e); process.exit(1); });
}

/* ── 05/10/2026: l'accesso non riparte due volte, e un conteggio interrotto per timeout si ritenta una volta ── */
assert.ok(/if\(S\.appReady&&\(event==='INITIAL_SESSION'\|\|event==='TOKEN_REFRESHED'\|\|event==='USER_UPDATED'\|\|event==='SIGNED_IN'\)\)\{S\.user=s\.user;return\}/.test(html),
  'INITIAL_SESSION, ad app già pronta, non deve far ripartire onLogin (la dashboard si caricava due volte)');
{
  const pezzo = js.match(/const ATTESE_RITENTO_MS = \[[\d, ]+\];[\s\S]*?async function conta\(leggiFn, nome, attese = ATTESE_RITENTO_MS\) \{[\s\S]*?\n  \}\n/);
  assert.ok(pezzo, 'manca conta con il ritento in veste-v2.js');
  /* 06/12/2026: tre ritenti, e il più lungo arriva oltre i 20 secondi del picco di Realtime del 06/12 */
  const attese = JSON.parse(pezzo[0].match(/ATTESE_RITENTO_MS = (\[[\d, ]+\])/)[1]);
  assert.strictEqual(attese.length, 3, 'tre ritenti per i timeout');
  assert.ok(attese.reduce((a, b) => a + b, 0) >= 40000, 'i ritenti coprono almeno 40 secondi');
  const conta = new Function(pezzo[0] + '\nreturn conta;')();
  const avvisi = []; const warn = console.warn; console.warn = (m) => avvisi.push(String(m));
  const sequenza = (...esiti) => { let i = 0; const f = async () => { const e = esiti[i++]; if (e instanceof Error) throw e; return e; }; f.chiamate = () => i; return f; };
  const timeout = () => new Error('canceling statement due to statement timeout');
  const casi = [];
  const t1 = sequenza(timeout(), 7);
  casi.push(conta(t1, 'ritento riuscito', [1, 1, 1]).then((r) => { assert.deepStrictEqual(r, { n: 7 }, 'dopo un timeout il secondo tentativo riuscito dà il numero'); assert.strictEqual(t1.chiamate(), 2); }));
  const t2 = sequenza(new Error('permission denied'), 7);
  casi.push(conta(t2, 'altro errore', [1, 1, 1]).then((r) => { assert.ok(r.errore && /permission denied/.test(r.errore), 'un errore che non è un timeout resta un errore'); assert.strictEqual(t2.chiamate(), 1, 'e non si ritenta'); }));
  const t3 = sequenza(timeout(), timeout(), timeout(), 7);
  casi.push(conta(t3, 'tre timeout poi letto', [1, 1, 1]).then((r) => { assert.deepStrictEqual(r, { n: 7 }, 'il quarto tentativo riuscito dà il numero'); assert.strictEqual(t3.chiamate(), 4); }));
  const t5 = sequenza(timeout(), timeout(), timeout(), timeout(), 7);
  casi.push(conta(t5, 'quattro timeout', [1, 1, 1]).then((r) => { assert.ok(r.errore && /4 tentativi/.test(r.errore), 'quattro timeout di fila: «non letto», mai uno zero'); assert.strictEqual(t5.chiamate(), 4, 'tre ritenti, non di più'); }));
  const t6 = sequenza(timeout(), new Error('permission denied'), 7);
  casi.push(conta(t6, 'timeout poi altro errore', [1, 1, 1]).then((r) => { assert.ok(r.errore && /permission denied/.test(r.errore), 'un errore vero dopo un timeout si dice subito'); assert.strictEqual(t6.chiamate(), 2); }));
  const t4 = sequenza(0);
  casi.push(conta(t4, 'zero vero', [1, 1, 1]).then((r) => assert.deepStrictEqual(r, { n: 0 }, 'uno zero letto resta zero')));
  Promise.all(casi).then(() => {
    console.warn = warn;
    assert.ok(avvisi.some((a) => a.includes('«altro errore»')) && avvisi.some((a) => a.includes('«quattro timeout»')) && !avvisi.some((a) => a.includes('«tre timeout poi letto»')) && !avvisi.some((a) => a.includes('«ritento riuscito»')), 'nella console solo i conteggi rimasti non letti, col loro nome');
    console.log('veste-v2 (accesso e ritento): ok');
  }).catch((e) => { console.warn = warn; console.error(e); process.exit(1); });
}
