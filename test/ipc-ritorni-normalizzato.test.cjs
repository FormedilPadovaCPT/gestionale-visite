// (05/12/2026, controllo di coerenza, sezione C gruppo 4) La regola dei ritorni legge l'IPC
// come il database (ciclo_regola e fp_regola_giorni: upper(trim())): «medio» o « ALTO » valgono
// MEDIO e ALTO anche nel controllo del verbale e nelle Scadenze. Prima davano «nessun ritorno».
// E «cantiere già finito» dice al tecnico che la chiusura del cantiere è proposta al Coordinatore.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const leggi = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const cv = leggi('controllo-verbale.js');
const annidata = (nome) => {
  const i = cv.indexOf(`function ${nome}(`);
  assert.ok(i >= 0, nome + ' in controllo-verbale.js: non trovata');
  return new Function(cv.slice(i, cv.indexOf('\n  }', i) + 4) + `\nreturn ${nome};`)();
};
const giorniCiclo = annidata('giorniCiclo');
const giorniFormedil = annidata('giorniFormedil');

const app = require('./_sorgente.cjs').sorgenteApp();
const iR = app.indexOf('function calcRientroFormedil(');
assert.ok(iR >= 0, 'calcRientroFormedil in index.html: non trovata');
const calcRientroFormedil = new Function(app.slice(iR, app.indexOf('\n}', iR) + 2) + '\nreturn calcRientroFormedil;')();

const varianti = (ipc) => [ipc.toLowerCase(), ` ${ipc} `, ipc[0] + ipc.slice(1).toLowerCase() + ' '];
let prove = 0;
for (const ipc of ['ALTO', 'MEDIO', 'BASSO', 'NR']) {
  for (let n = 1; n <= 6; n++) {
    for (const aut of [false, true]) {
      for (const v of varianti(ipc)) {
        assert.strictEqual(giorniCiclo(n, v, aut), giorniCiclo(n, ipc, aut), `giorniCiclo(${n}, ${JSON.stringify(v)}, ${aut})`);
        assert.strictEqual(giorniFormedil(n, v), giorniFormedil(n, ipc), `giorniFormedil(${n}, ${JSON.stringify(v)})`);
        assert.deepStrictEqual(calcRientroFormedil('2026-12-01', n, v), calcRientroFormedil('2026-12-01', n, ipc), `calcRientroFormedil(${n}, ${JSON.stringify(v)})`);
        prove += 3;
      }
    }
  }
}
assert.strictEqual(giorniFormedil(1, ' alto '), 3, 'IPC alto con spazi e minuscolo: 3 giorni');
assert.strictEqual(giorniCiclo(2, 'medio', false), 22, 'IPC medio minuscolo alla 2ª: 22 giorni');
assert.strictEqual(giorniCiclo(1, '', false), null, 'IPC vuoto vale NR');

const es = leggi('esito-incarico.js');
assert.match(es, /r\.proposta_chiusura/, 'l\'avviso legge la risposta del database sulla proposta di chiusura');
assert.match(es, /La chiusura del cantiere è proposta al Coordinatore, che la conferma\./);
assert.match(es, /la proposta di chiusura del cantiere nata dall'esito, se nessuno l'ha ancora decisa, cade/);

console.log(`ok — IPC letto come il database nella regola dei ritorni (${prove} confronti), proposta di chiusura dall'esito`);
