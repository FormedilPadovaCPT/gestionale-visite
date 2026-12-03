// node test/promemoria-ricontrolli-eccezione14.test.cjs
// (03/12/2026, controllo di coerenza; approvato dall'utente) Il promemoria dei ricontrolli del lunedì è l'ECCEZIONE 14:
// parte dal giro pg_cron (il cron di GitHub arrivava con 8-12 ore di ritardo), la copia nascosta e i cantieri da
// riassegnare vanno al Coordinatore di s_config, e la mail al tecnico è col Lei.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const leggi = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const f = leggi('supabase/functions/promemoria-ricontrolli/index.ts');
const yml = leggi('.github/workflows/promemoria-ricontrolli.yml');
const sql = leggi('supabase/sql/2026_12_03_promemoria_ricontrolli_giro.sql');

assert.ok(/ECCEZIONE 14/.test(f), 'la funzione dice che è l\'eccezione 14');
assert.ok(/req\.headers\.get\('X-Promemoria-Ricontrolli'\)/.test(f), 'accetta la chiave del giro pg_cron');
assert.ok(/config\('promemoria_ricontrolli_token'\)/.test(f), 'e la confronta con s_config');
assert.ok(/const COORD = \(await config\('coordinatore_email'\)\) \|\| UFFICIO/.test(f), 'il Coordinatore viene da s_config');
assert.ok(/sendMail\(token, t\.email, [^\n]*, html, COORD\)/.test(f), 'copia nascosta al Coordinatore');
assert.ok(/sendMail\(token, COORD, `Rientri scaduti/.test(f), 'cantieri da riassegnare al Coordinatore');
assert.ok(/sub: UFFICIO/.test(f) && /From: Gestionale Visite <\$\{UFFICIO\}>/.test(f), 'spedisce sempre la casella dell\'ufficio');
assert.ok(/email === UFFICIO\.toLowerCase\(\)/.test(f), 'l\'invio a mano resta della segreteria');
assert.ok(!/Ciao /.test(f) && !/chiudilo/.test(f) && !/tuoi cantieri/.test(f), 'niente «Ciao» né tu');
assert.ok(/Gentile \$\{saluto\[/.test(f), '«Gentile» con titolo e cognome');
assert.ok(!/^\s*schedule:/m.test(yml), 'GitHub non lo lancia più da solo');
assert.ok(/workflow_dispatch:/.test(yml), 'resta il lancio a mano');
assert.ok(/cron\.schedule\(\s*'promemoria-ricontrolli-giro',\s*'50 5 \* \* 1'/.test(sql), 'giro pg_cron del lunedì');
assert.ok(/X-Promemoria-Ricontrolli/.test(sql) && /promemoria_ricontrolli_token/.test(sql), 'con la sua chiave');
assert.ok(/raise exception/.test(sql), 'e un errore se la funzione non risponde 200');
console.log('promemoria-ricontrolli-eccezione14: ok');
