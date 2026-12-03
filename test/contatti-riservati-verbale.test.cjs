// node test/contatti-riservati-verbale.test.cjs
// (03/12/2026, controllo di coerenza) I CONTATTI RISERVATI NON ENTRANO NEL VERBALE DA SOLI, E IN RUBRICA LI VEDE SOLO
// LA SEGRETERIA. persone.contatti_riservati elenca e-mail e telefoni da tenere per la segreteria (25/09/2026): la
// ricerca in Rubrica e la scheda di modifica li nascondevano già (rubrica_persona_*), ma la scelta di una persona nel
// modulo della visita li copiava nel verbale, e la scheda di dettaglio in Rubrica li mostrava a tutti.
// Dati INVENTATI.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

/* la funzione vera, presa dal file */
const i = html.indexOf('function _senzaRiservati(r){');
assert.ok(i > 0, 'trovo _senzaRiservati');
const src = html.slice(i, html.indexOf('\n}\n', i) + 3);
const ctx = {};
vm.runInNewContext(src + '\nthis.f=_senzaRiservati', ctx);
const f = ctx.f;

const p = { persona_id: 'x', nome: 'Mario', cognome: 'Rossi', email: 'ufficio@esempio.invalid', telefono: '049000000',
  telefono2: '3330000000', contatti_riservati: ['telefono2'] };
const out = f(p);
assert.strictEqual(out.telefono2, null, 'il cellulare riservato non passa');
assert.strictEqual(out.telefono, '049000000', 'il telefono d\'ufficio sì');
assert.strictEqual(out.email, 'ufficio@esempio.invalid');
assert.strictEqual(p.telefono2, '3330000000', 'la scheda letta non si tocca: si lavora su una copia');
assert.strictEqual(f({ nome: 'A', contatti_riservati: [] }).nome, 'A', 'senza riservati resta com\'è');
assert.strictEqual(f(null), null, 'e niente errori senza scheda');

/* chi la usa */
const ac = html.slice(html.indexOf('function attachPersonAC'), html.indexOf('function attachPersonAC') + 1500);
assert.ok(/const pick=r0=>\{\n\s+const r=_senzaRiservati\(r0\)/.test(ac), 'la scelta dall\'elenco nel modulo della visita');
assert.ok(/function _applyPersonaAlForm\(ruolo,r0\)\{\n\s+const r=_senzaRiservati\(r0\)/.test(html), 'la compilazione del riquadro (persona esistente, creata o modificata)');
const det = html.slice(html.indexOf("else if(tipo==='persona'){"), html.indexOf("else if(tipo==='persona'){") + 2500);
assert.ok(/const r=window\.__isSegreteria\?r0:_senzaRiservati\(r0\)/.test(det), 'la scheda di dettaglio in Rubrica');
assert.ok(/🔒 riservato \(solo segreteria\)/.test(det), 'e dice che c\'è un contatto riservato');
assert.ok(!/\['Email 2',r\.email2\]/.test(det), 'nessun valore della scheda senza esc');

console.log('contatti-riservati-verbale: ok');
