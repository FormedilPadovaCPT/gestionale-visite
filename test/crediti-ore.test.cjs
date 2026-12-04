// Crediti formativi nel gestionale (17/11/2026): la copia del conteggio deve essere
// quella generata dalla fonte della segreteria, e il riquadro deve calcolare come lei.
const test = require('node:test');
// (04/12/2026) il conteggio usa la data di oggi: le prove la fissano al giorno in cui sono state scritte,
// altrimenti una scadenza del fixture passata nel calendario le fa fallire (il 04/12 il triennio chiuso il 03/12).
test.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-20T10:00:00Z') });
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { genera, FONTE, DEST } = require('../tools/genera-crediti-ore.cjs');
// La fonte sta nel repo della segreteria: su GitHub (pubblicazione) non c'è, e i due
// confronti si fanno solo sul PC, dove i due repo stanno uno accanto all'altro.
const SENZA_FONTE = fs.existsSync(FONTE) ? false : 'fonte della segreteria non presente (GitHub)';

test('crediti-ore.js è la copia generata da segreteria-app/js/doc-tecnici-ore.js', { skip: SENZA_FONTE }, () => {
  const attuale = fs.readFileSync(DEST, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(attuale, genera(), 'copia non allineata: lancia node tools/genera-crediti-ore.cjs');
});

test('il riquadro calcola come la segreteria (stessi dati, stesso esito)', { skip: SENZA_FONTE }, async () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola } = require('../crediti-formativi.js');
  const fonte = await import(require('url').pathToFileURL(path.join(__dirname, '..', '..', 'segreteria-app', 'js', 'doc-tecnici-ore.js')).href);
  const req = [
    { id: 5, codice: 'corso_120h', descrizione: 'Corso 120 ore' },
    { id: 6, codice: 'agg_coordinatore', descrizione: 'Agg. coord.', ore_soglia: 40, durata_mesi: 60, preavviso_giorni: 180, periodo_mobile: true, decadenza_mesi: 120, origine_requisito_id: 5 },
    { id: 8, codice: 'formatori', descrizione: 'Formatori', ore_soglia: 24, ore_soglia_corsi: 8, durata_mesi: 36, preavviso_giorni: 180, docenza_alternativa: true, recupero_ore: true },
  ];
  const doc = [
    { tecnico_id: 'T1', requisito_id: 5, data_inizio: '2015-01-31' },
    { tecnico_id: 'T1', requisito_id: 6, tipo: 'aggiornamento', data_inizio: '2023-05-01', ore: 24 },
    { tecnico_id: 'T1', requisito_id: 8, tipo: 'attestato', data_inizio: '2016-01-17' },
  ];
  const [x] = calcola({ requisiti: req, tecnici: [{ tecnico_id: 'T1' }], documenti: doc });
  const oggi = new Date().toLocaleDateString('sv-SE');
  const coord = fonte.statoConOre(req[1], doc.filter((d) => d.requisito_id === 6), oggi, doc.filter((d) => d.requisito_id === 5));
  const form = fonte.statoConOre(req[2], doc.filter((d) => d.requisito_id === 8), oggi);
  assert.equal(x.voci.length, 2, 'solo i requisiti a ore');
  assert.equal(x.voci[0].s.classe, coord.classe);
  assert.equal(x.voci[0].s.scadenza, coord.scadenza);
  assert.equal(x.voci[1].s.classe, form.classe);
  assert.equal(x.voci[1].s.scadenza, form.scadenza);
});

test('caricamento del tecnico: che cosa si può caricare per quale requisito', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { tipiPer } = require('../crediti-formativi.js');
  assert.deepEqual(tipiPer({ id: 5 }), ['attestato'], 'il corso da 120 ore è solo un attestato');
  assert.deepEqual(tipiPer({ ore_soglia: 40 }), ['aggiornamento', 'attestato'], 'coordinatore: niente docenza');
  assert.deepEqual(tipiPer({ ore_soglia: 24, docenza_alternativa: true }), ['aggiornamento', 'docenza', 'attestato']);
});

test('caricamento del tecnico: i controlli prima dell’invio', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { controlla } = require('../crediti-formativi.js');
  const file = { type: 'application/pdf', size: 1000 };
  const buono = { requisito_id: 6, tipo: 'aggiornamento', data_inizio: '2026-10-01', descrizione: 'Corso', ore: 8, ore_di_corso: null, file };
  assert.equal(controlla(buono, '2026-11-17'), '');
  assert.match(controlla({ ...buono, data_inizio: '2026-12-01' }, '2026-11-17'), /futuro/);
  assert.match(controlla({ ...buono, ore: null }, '2026-11-17'), /ore/);
  assert.equal(controlla({ ...buono, tipo: 'attestato', ore: null }, '2026-11-17'), '', 'l’attestato di base può non avere ore');
  assert.match(controlla({ ...buono, ore_di_corso: 10 }, '2026-11-17'), /superare/);
  assert.match(controlla({ ...buono, file: null }, '2026-11-17'), /file/);
  assert.match(controlla({ ...buono, file: { type: 'application/zip', size: 10 } }, '2026-11-17'), /PDF/);
  assert.match(controlla({ ...buono, file: { type: 'application/pdf', size: 11 * 1024 * 1024 } }, '2026-11-17'), /10 MB/);
});

/* caso Caon del 18/11/2026, coi requisiti veri del catalogo */
const REQ = [
  { id: 5, codice: 'corso_120h', descrizione: 'Attestato corso 120 ore coordinatore' },
  { id: 6, codice: 'agg_coordinatore', descrizione: 'Aggiornamento coordinatore 40 ore', ore_soglia: 40, durata_mesi: 60, preavviso_giorni: 180, periodo_mobile: true, decadenza_mesi: 120, origine_requisito_id: 5 },
  { id: 8, codice: 'formatori', descrizione: 'Formazione per formatori', ore_soglia: 24, ore_soglia_corsi: 8, durata_mesi: 36, preavviso_giorni: 180, docenza_alternativa: true, recupero_ore: true },
];
const DOC_CAON = [
  { tecnico_id: 'C', requisito_id: 5, tipo: null, data_inizio: '2024-12-21', descrizione: 'Corso 120 ore' },
  { tecnico_id: 'C', requisito_id: 8, tipo: 'attestato', data_inizio: '2014-12-03', descrizione: 'Autocertificazione formatore' },
  { tecnico_id: 'C', requisito_id: 6, tipo: 'aggiornamento', data_inizio: '2025-04-17', ore: 4, descrizione: 'Formazione tecnici 2025' },
  { tecnico_id: 'C', requisito_id: 8, tipo: 'aggiornamento', data_inizio: '2025-04-17', ore: 4, ore_di_corso: 4, descrizione: 'Formazione tecnici 2025' },
  { tecnico_id: 'C', requisito_id: 6, tipo: 'aggiornamento', data_inizio: '2022-01-21', ore: 4, descrizione: 'Esercitazione audit' },
  { tecnico_id: 'C', requisito_id: 8, tipo: 'aggiornamento', data_inizio: '2022-01-21', ore: 4, ore_di_corso: 4, descrizione: 'Esercitazione audit' },
  { tecnico_id: 'C', requisito_id: 8, tipo: 'aggiornamento', data_inizio: '2024-05-06', ore: 3, ore_di_corso: 3, descrizione: 'Buone prassi' },
];

test('tessere: che cosa conta e fino a quando, documento per documento', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola, contaFino } = require('../crediti-formativi.js');
  const [x] = calcola({ requisiti: REQ, tecnici: [{ tecnico_id: 'C' }], documenti: DOC_CAON });
  const [coord, form] = x.voci;
  assert.equal(contaFino(coord.r, coord.s, DOC_CAON[2]).testo, 'fino al 17/04/2030', 'coordinatore: cinque anni dalla data');
  assert.equal(contaFino(coord.r, coord.s, DOC_CAON[4]).chiuso, true, 'prima dell’abilitazione non conta');
  assert.equal(contaFino(form.r, form.s, DOC_CAON[3]).testo, 'fino al 03/12/2026', 'formatore: fine del triennio in cui cade');
  assert.match(contaFino(form.r, form.s, DOC_CAON[5]).testo, /triennio chiuso il 03\/12\/2023/);
});

test('tessere: lo stesso corso per due requisiti è una riga sola', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola, cartaMia } = require('../crediti-formativi.js');
  const dati = { requisiti: REQ, tecnici: [{ tecnico_id: 'C' }], documenti: DOC_CAON, invii: [] };
  const html = cartaMia(calcola(dati)[0], dati, '');
  assert.equal((html.match(/Formazione tecnici 2025/g) || []).length, 1);
  assert.match(html, /Coordinatore: conta/);
  assert.match(html, /non contano più \(1\)/, 'l’esercitazione del 2022 non conta più per nessuno dei due');
  // con questi soli documenti il primo triennio (2014-2017) resta senza ore: non in regola, bordo rosso
  assert.match(html, /cr-tessera s-da/);
  assert.match(html, /cr-tessera s-ok/, 'il coordinatore è nei primi cinque anni');
});

test('documenti: «Scarica» solo dove c’è un file, e anche sui caricamenti in attesa', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola, cartaMia } = require('../crediti-formativi.js');
  const doc = DOC_CAON.map((d, i) => ({ ...d, id: 100 + i, ha_file: i === 3 }));
  const dati = { requisiti: REQ, tecnici: [{ tecnico_id: 'C' }], documenti: doc, invii: [{ id: 7, tecnico_id: 'C', requisito_id: 8, stato: 'da_verificare', data_inizio: '2026-11-10', descrizione: 'Nuovo', ore: 8 }] };
  const html = cartaMia(calcola(dati)[0], dati, '');
  assert.match(html, /data-cr-scarica="doc:103"/, 'il corso del 2025 si scarica dalla riga che ha il file (quella del formatore)');
  assert.match(html, /data-cr-scarica="invio:7"/);
  assert.equal((html.match(/data-cr-scarica="doc:/g) || []).length, 1, 'niente pulsante dove il file non c’è');
});

test('tessere: nel quadro di tutti prima chi ha bisogno', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola, tabella } = require('../crediti-formativi.js');
  const dati = { requisiti: REQ, tecnici: [{ tecnico_id: 'C', tecnico_cognome: 'Caon' }, { tecnico_id: 'Z', tecnico_cognome: 'Abate' }], documenti: DOC_CAON };
  const html = tabella(calcola(dati));
  // Caon ha un requisito «non in regola», Abate solo «mancanti»: prima Caon, anche se in ordine alfabetico verrebbe dopo
  assert.ok(html.indexOf('Caon') < html.indexOf('Abate'), 'non in regola viene prima di mancante');
});

test('senza documenti il requisito è «mancante», non in regola', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { stato } = require('../crediti-formativi.js');
  assert.equal(stato({ ore_soglia: 24, durata_mesi: 36 }, [], [], '2026-11-17').classe, 'mancante');
});

/* contratto, polizze e attestati emessi (18/11/2026) */
test('contratto e polizze: stato con la regola della segreteria, file solo dove c’è', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { contrattoPolizze } = require('../crediti-formativi.js');
  const dati = {
    altri_requisiti: [
      { id: 1, breve: 'Contratto', rinnovo: 'tacito', durata_mesi: 12, preavviso_giorni: 60 },
      { id: 2, breve: 'RC professionale', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
      { id: 3, breve: 'RC terzi', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
    ],
    altri_documenti: [
      { id: 125, requisito_id: 1, descrizione: 'contratto prot 2406/2025', data_inizio: '2025-04-17', ha_file: false },
      { id: 119, requisito_id: 2, descrizione: 'Assicurazione', data_inizio: '2023-04-08', data_fine: '2024-04-08', ha_file: true },
    ],
  };
  const html = contrattoPolizze(dati);
  assert.match(html, /Rinnovo tacito/);
  assert.match(html, /Scaduto il 08\/04\/2024/);
  assert.match(html, /Mancante/, 'RC terzi senza documenti');
  assert.equal((html.match(/data-cr-scarica="doc:/g) || []).length, 1);
  assert.equal(contrattoPolizze({}), '', 'chi non è tecnico non riceve niente');
});

test('contratto e polizze: sotto ogni polizza c’è che cosa copre (18/11/2026)', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { contrattoPolizze } = require('../crediti-formativi.js');
  const html = contrattoPolizze({
    altri_requisiti: [
      { id: 2, codice: 'polizza_rc_prof', breve: 'RC professionale', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
      { id: 3, codice: 'polizza_rc_terzi', breve: 'RC terzi', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
      { id: 4, codice: 'polizza_infortuni', breve: 'Infortuni', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
    ],
    altri_documenti: [],
  });
  assert.equal((html.match(/class="doc-piccolo cr-spiega"/g) || []).length, 3);
  assert.match(html, /un tuo errore nel lavoro/);
  assert.match(html, /a una persona, a un animale o a una cosa/);
  assert.match(html, /Copre te/);
});

test('contratto e polizze: la tutela legale facoltativa si vede solo se consegnata (27/11/2026)', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { contrattoPolizze } = require('../crediti-formativi.js');
  const req = [
    { id: 4, codice: 'polizza_infortuni', breve: 'Infortuni', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60 },
    { id: 9, codice: 'polizza_tutela_legale', breve: 'Tutela legale', rinnovo: 'scadenza', durata_mesi: 12, preavviso_giorni: 60, facoltativo: true },
  ];
  const senza = contrattoPolizze({ altri_requisiti: req, altri_documenti: [] });
  assert.doesNotMatch(senza, /Tutela legale/, 'chi non l’ha consegnata non la vede');
  assert.match(senza, /Infortuni/);
  const con = contrattoPolizze({ altri_requisiti: req, altri_documenti: [
    { id: 500, requisito_id: 9, descrizione: 'Roland 82.0006567', data_inizio: '2026-01-31', data_fine: '2027-01-31', ha_file: true }] });
  assert.match(con, /Tutela legale/);
  assert.match(con, /Facoltativa/);
});

test('attestati emessi: scarica solo dove il PDF è collegato', () => {
  const { attestatiEmessi } = require('../crediti-formativi.js');
  const html = attestatiEmessi({ attestati_emessi: [
    { id: 6700, titolo: 'Formazione Tecnici', tipo: 'corso', attestato_data: '2026-09-25', ore_frequentate: 3.5, attestato_numero: '4/2026', ha_file: true },
    { id: 5348, titolo: 'Formazione tecnici', tipo: 'corso', data_inizio: '2023-06-26', attestato_numero: '5348', ha_file: false },
  ] });
  assert.match(html, /data-cr-scarica="iscr:6700"/);
  assert.match(html, /n\. 4\/2026/);
  assert.match(html, /PDF non in archivio/);
  assert.equal(attestatiEmessi({}), '');
});

/* tecnico verificatore UNI 11751-2 (18/11/2026) */
test('tecnico verificatore: solo agli asseveratori, con le verifiche dall’app asseverazione', () => {
  globalThis.creditiOre = require('../crediti-ore.js');
  const { calcola, cartaMia } = require('../crediti-formativi.js');
  const UNI = { id: 7, codice: 'uni_11751', descrizione: 'Attestato Tecnico verificatore UNI 11751-2', per_chi: 'asseveratori', ore_soglia: 16, durata_mesi: 36, preavviso_giorni: 180, verifiche_soglia: 3, verifiche_gu_soglia: 6, affiancamento_giorni_soglia: 10 };
  const dati = {
    requisiti: [UNI],
    tecnici: [{ tecnico_id: 'V', tecnico_cognome: 'Visentini', asseveratore: true }, { tecnico_id: 'C', tecnico_cognome: 'Caon', asseveratore: false }],
    documenti: [{ id: 133, tecnico_id: 'V', requisito_id: 7, tipo: 'attestato', data_inizio: '2026-04-23' }],
    verifiche: [
      { tecnico_id: 'V', pratica: 'P 2026/03', tipo: 'asseverazione', ruolo: 'osservatore', data: '2026-11-10', gu: 3.5, giornate: 3.5 },
      { tecnico_id: 'V', pratica: 'P 2026/04', tipo: 'asseverazione', ruolo: 'osservatore', data: '2026-11-09', gu: 4.5, giornate: 4.5 },
    ],
    invii: [],
  };
  const lista = calcola(dati);
  assert.equal(lista[1].voci.length, 0, 'chi non è asseveratore non ha il requisito');
  const [v] = lista[0].voci;
  assert.equal(v.s.classe, 'senzadata');
  assert.equal(v.s.affiancamento, 8);
  const html = cartaMia(lista[0], dati, '');
  assert.match(html, /Ti mancano 2 giorni di affiancamento/);
  assert.match(html, /P 2026\/03/);
});
