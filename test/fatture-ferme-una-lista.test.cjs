// node test/fatture-ferme-una-lista.test.cjs
// (04/12/2026, controllo di coerenza, sezione C, approvato dall'utente) LE FATTURE FERME SONO UNA LISTA SOLA.
// Prima: il numero «fatture ferme» di Oggi contava con fattura_questioni_aperte senza eseguire il controllo dei
// verbali e con .limit(40) senza ordine, il riquadro della Zona eseguiva il controllo e ordinava per numero; e un
// verbale che il controllo non riusciva a guardare (avviso «errore») non si registrava, il database rifiutava
// l'approvazione, ma né la Zona né la segreteria dicevano perché. Ora una funzione sola (fattureFerme) per Oggi e
// per la Zona, e controllaFattura dice quali verbali restano senza controllo, col motivo.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const leggi = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
const html = leggi('index.html');
const js = leggi('questioni-verbali.js');
const cc = leggi('cantieri-critici-coord.js');
const Q = require(path.join(dir, 'questioni-verbali.js'));

/* ── il motivo dei verbali che il controllo non è riuscito a guardare ── */
assert.strictEqual(typeof Q.motiviNonGuardati, 'function', 'c\'è chi raccoglie il motivo');
const r = { daSistemare: [
  { visita: { visita_id: 'a', nr_verbale: '0066' }, avvisi: [{ chi: 'ritorno-non-dovuto', testo: 'ritorno non previsto' }] },
  { visita: { visita_id: 'c', nr_verbale: '0091' }, avvisi: [{ chi: 'errore', testo: 'Non sono riuscito a controllare questo verbale: data mancante' }] },
] };
assert.deepStrictEqual(Q.motiviNonGuardati(r), { c: 'Non sono riuscito a controllare questo verbale: data mancante' });
assert.deepStrictEqual(Q.motiviNonGuardati(null), {});
const dc = Q.conMotivo([{ visita_id: 'c', nr_verbale: '0091' }, { visita_id: 'd', nr_verbale: '0100' }], Q.motiviNonGuardati(r));
assert.strictEqual(dc[0].motivo, 'Non sono riuscito a controllare questo verbale: data mancante', 'col motivo del controllo');
assert.ok(/nessun controllo registrato/.test(dc[1].motivo), 'senza motivo del controllo, si dice che cosa manca nel database');

/* ── controllaFattura legge dal database che cosa resta senza controllo ── */
const cf = js.slice(js.indexOf('async function controllaFattura'), js.indexOf('function fattureFerme'));
assert.ok(/rpc\('fattura_verbali_da_controllare'/.test(cf), 'lo stesso criterio del trigger che rifiuta l\'approvazione');
assert.ok(/if \(eDc\) throw/.test(cf), 'una lettura fallita si dice');
assert.ok(/daControllare: conMotivo\(/.test(cf), 'e lo restituisce, col motivo');

/* ── una lista sola per la Zona e per Oggi ── */
const ff = js.slice(js.indexOf('function fattureFerme'), js.indexOf('const api ='));
assert.ok(ff.indexOf("order('id', { ascending: false })") > 0 && ff.indexOf('.limit(40)') > 0, 'stesse fatture, nello stesso ordine');
assert.ok(ff.indexOf('controllaFattura(f.id') > 0 && ff.indexOf('controllaFattura(f.id') < ff.indexOf("rpc('fattura_questioni_aperte'"), 'prima il controllo, poi il database');
assert.ok(/daControllare\[f\.id\]\)/.test(ff), 'una fattura con verbali non guardati è ferma');
assert.ok(/if \(giroFatture\) return giroFatture/.test(ff), 'Oggi e la Zona insieme fanno un giro solo');
const oggi = cc.slice(cc.indexOf('async function contaPerOggi'), cc.indexOf('window.contaZonaCoord'));
assert.ok(/QuestioniVerbali\.fattureFerme\('oggi'\)\)\.ferme\.length/.test(oggi), 'il numero di Oggi viene dalla stessa lista');
assert.ok(!/fattura_questioni_aperte/.test(oggi), 'Oggi non conta più per conto suo');
const lf = html.slice(html.indexOf('async function loadFattureCoord'), html.indexOf('window.loadFattureCoord=loadFattureCoord'));
assert.ok(/QuestioniVerbali\.fattureFerme\('zona coordinatore'\)/.test(lf), 'il riquadro della Zona usa la stessa lista');
assert.ok(/Il controllo non &egrave; riuscito a guardare/.test(lf), 'e dice quali verbali il controllo non ha guardato');

/* ── versioni degli script ── */
const ver = (f) => +((html.match(new RegExp(`<script src="${f}\\.js\\?v=(\\d+)"></script>`)) || [])[1] || 0);
assert.ok(ver('questioni-verbali') >= 5 && ver('cantieri-critici-coord') >= 8, 'versioni degli script aggiornate');

console.log('ok — fatture ferme: una lista sola per Oggi e per la Zona');
