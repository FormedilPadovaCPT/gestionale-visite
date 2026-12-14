// node test/invio-cse-da-precedenti.test.cjs
// (14/12/2026) Il verbale CPT/26_27/0038 del cantiere Sartorato (Montegrotto, via Roma 123-125) è partito senza
// il coordinatore per la sicurezza: nel verbale c'era il nome del CSE ma non l'e-mail, e nei verbali importati dal
// vecchio gestionale l'indirizzo stava solo in email_coor, che il modulo di invio non legge. Ora, se manca l'e-mail
// del CSE (o del CSP), l'invio la riprende dal verbale precedente dello stesso cantiere con la stessa persona.
const assert = require('assert');
const { sorgenteApp } = require('./_sorgente.cjs');
const html = sorgenteApp();
const pezzo = (re, cosa) => { const m = html.match(re); assert.ok(m, 'non trovo ' + cosa); return m[0]; };

const blocco = pezzo(/function _evFiguraDaPrecedenti\(ruolo,v,prec\)\{[\s\S]*?\n\}\n/, '_evFiguraDaPrecedenti');
const f = new Function(blocco + '\nreturn _evFiguraDaPrecedenti;')();

// il caso Sartorato: verbale nuovo col nome, precedenti col solo email_coor
const v0038 = { cse: 'Arch. Renzo Ballarin', cse_cog: 'Ballarin', cse_email: null, csp: null };
const precSartorato = [
  { data_visita: '2026-09-11', cse: 'Arch Renzo Ballarin', cse_email: null, csp: null, email_coor: 'info@architettoballarin.it' },
  { data_visita: '2026-07-10', cse: 'Arch Renzo Ballarin', cse_email: null, csp: null, email_coor: 'vecchio@example.it' },
];
const t = f('CSE', v0038, precSartorato);
assert.ok(t, 'Sartorato: il CSE si ritrova');
assert.strictEqual(t.email, 'info@architettoballarin.it', 'vale il verbale precedente più recente');
assert.strictEqual(t.ruolo, 'CSE');
assert.strictEqual(t.daVerbale, '2026-09-11', 'la riga dice da quale verbale viene');

// cse_email del verbale precedente vince su email_coor
assert.strictEqual(f('CSE', v0038, [{ data_visita: '2026-12-10', cse: 'Arch. Renzo Ballarin', cse_cog: 'Ballarin', cse_email: 'ballarin@pec.it', email_coor: 'altro@example.it' }]).email, 'ballarin@pec.it');

// persona diversa: niente
assert.strictEqual(f('CSE', v0038, [{ data_visita: '2026-09-11', cse: 'Ing. Mario Rossi', email_coor: 'rossi@example.it' }]), null, 'un altro CSE non presta il suo indirizzo');

// CSE e CSP diversi: email_coor non si sa di chi sia, non si usa
assert.strictEqual(f('CSE', v0038, [{ data_visita: '2026-09-11', cse: 'Arch Renzo Ballarin', csp: 'Ing. Mario Rossi', email_coor: 'chi@example.it' }]), null, 'con CSE e CSP diversi email_coor non si attribuisce');
// CSE e CSP la stessa persona: sì
assert.strictEqual(f('CSE', v0038, [{ data_visita: '2026-09-11', cse: 'Arch Renzo Ballarin', csp: 'Ballarin Renzo', email_coor: 'info@architettoballarin.it' }]).email, 'info@architettoballarin.it');

// il CSP allo stesso modo
const vCsp = { csp: 'Geom. Anna Verdi', csp_email: '', cse: 'Geom. Anna Verdi' };
assert.strictEqual(f('CSP', vCsp, [{ data_visita: '2026-05-01', csp: 'Geom Anna Verdi', cse: 'Geom Anna Verdi', email_coor: 'verdi@example.it' }]).email, 'verdi@example.it');

// senza nome, o indirizzo non valido: niente
assert.strictEqual(f('CSE', { cse: '', cse_cog: '' }, precSartorato), null, 'senza nome del CSE non si cerca');
assert.strictEqual(f('CSE', v0038, [{ data_visita: '2026-09-11', cse: 'Arch Renzo Ballarin', email_coor: 'non è una mail' }]), null, 'indirizzo non valido scartato');

// la chiamata nell'invio, la lettura che dice quando non riesce, e la riga che lo mostra
const invio = pezzo(/async function inviEmailVerbaleFromList\(vid,opz\)\{[\s\S]*?\n\}\n/, 'inviEmailVerbaleFromList');
assert.ok(/cse,cse_cog,cse_email,/.test(invio) && /cantiere_id,/.test(invio), 'la visita porta cognome del CSE e cantiere');
assert.ok(/await _evFigureDaPrecedenti\(v,emails\)/.test(invio), 'l’invio cerca l’indirizzo nei verbali precedenti');
const lettura = pezzo(/async function _evFigureDaPrecedenti\(v,emails\)\{[\s\S]*?\n\}\n/, '_evFigureDaPrecedenti');
assert.ok(/if\(error\)\{[^}]*toast\('Non sono riuscito a leggere i verbali precedenti/.test(lettura), 'se la lettura non riesce lo dice');
assert.ok(/\.eq\('cantiere_id',v\.cantiere_id\)/.test(lettura) && /\.neq\('visita_id',v\.visita_id\)/.test(lettura), 'solo lo stesso cantiere, mai il verbale stesso');
assert.ok(/e\.daVerbale\?`[^`]*indirizzo preso dal verbale del/.test(html), 'nella riga si vede da quale verbale viene l’indirizzo');

console.log('ok — invio del verbale: CSE e CSP senza e-mail si riprendono dal verbale precedente del cantiere');
