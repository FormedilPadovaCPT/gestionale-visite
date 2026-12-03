// node test/modifica-cantiere-solo-cambiati.test.cjs
// (03/12/2026, controllo di coerenza; approvato dall'utente) «MODIFICA CANTIERE»: APRIRE E SALVARE NON CAMBIA NIENTE.
// Prima il salvataggio riscriveva tutti i campi della scheda: rimetteva i valori vecchi sopra una correzione fatta
// altrove nel frattempo, e una tendina senza il valore del database (tipo di opera fuori elenco) lo svuotava.
// Dati INVENTATI.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

const i = html.indexOf('function _cantiereCambiati(orig,nuovi){');
assert.ok(i > 0, 'trovo _cantiereCambiati');
const src = html.slice(i, html.indexOf('\n}\n', i) + 3);
const ctx = {};
vm.runInNewContext(src + '\nthis.f=_cantiereCambiati', ctx);
const f = (a, b) => JSON.parse(JSON.stringify(ctx.f(a, b)));   // oggetti del contesto vm: si confrontano come JSON

const orig = { cantiere_indirizzo: 'Via Roma', cantiere_civico: '1', cantiere_cap: '01234', cantiere_tip_int: 5,
  cantiere_tip_ope: '12', cantiere_importo: null, cantiere_descrizione: 'Scuola ', data_ult: '2026-11-03',
  cantiere_committente_id: 'abc', lotto: null };
const uguali = { cantiere_indirizzo: 'Via Roma', cantiere_civico: '1', cantiere_cap: '01234', cantiere_tip_int: 5,
  cantiere_tip_ope: 12, cantiere_importo: null, cantiere_descrizione: 'Scuola', data_ult: '2026-11-03',
  cantiere_committente_id: 'abc', lotto: null };
assert.deepStrictEqual(Object.keys(f(orig, uguali)), [], 'aprire e salvare senza toccare: niente da scrivere');
assert.deepStrictEqual(f(orig, { ...uguali, cantiere_civico: '3' }), { cantiere_civico: '3' }, 'solo il campo cambiato');
assert.deepStrictEqual(f(orig, { ...uguali, cantiere_cap: '1234' }), { cantiere_cap: '1234' }, 'lo zero davanti conta nei testi');
assert.deepStrictEqual(f(orig, { ...uguali, cantiere_committente_id: null }), { cantiere_committente_id: null }, 'svuotare apposta si scrive');
assert.deepStrictEqual(f({ a: 'x' }, { a: '' }), { a: '' }, 'da pieno a vuoto è un cambio');

/* chi la usa */
const save = html.slice(html.indexOf('if(window._editCantId){\n    /* (03/12/2026'), html.indexOf('if(window._editCantId){\n    /* (03/12/2026') + 1200);
assert.ok(/const upd=_cantiereCambiati\(_o,fields\)/.test(save), 'il salvataggio calcola i soli cambiati');
assert.ok(/update\(upd\)\.eq\('cantiere_id',window\._editCantId\)/.test(save), 'e scrive solo quelli');
assert.ok(!/\.update\(fields\)\.eq\('cantiere_id',window\._editCantId\)/.test(html), 'mai più tutta la scheda');
assert.ok(/window\._editCantOrig = c\b/.test(html), 'la scheda ricorda i valori all\'apertura');
assert.ok(/window\._editCantOrig=null/.test(html), 'e li dimentica al reset');
assert.ok(/selComEScritto\(\$\('mc-tip-ope'\), c\.cantiere_tip_ope\)/.test(html), 'il tipo di opera fuori elenco resta visibile');
console.log('modifica-cantiere-solo-cambiati: ok');
