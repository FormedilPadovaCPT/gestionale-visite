// node test/testi-regole-vigenti.test.cjs
// (04/12/2026, controllo di coerenza, sezione C gruppo 1, approvato dall'utente) Testi rimasti
// indietro rispetto alle regole:
//  · l'avviso «fuori procedura» spiega l'archiviazione sulla visita del CICLO (regola del 01/10),
//    non per accesso («alla 2ª visita con IPC assente o basso, e dalla 3ª in poi…»);
//  · la nuvoletta della Zona Coordinatore non parla più di «fatture da approvare»: dal 02/12 la
//    fattura la approva la segreteria, il Coordinatore chiude i verbali che la fermano;
//  · la mail del verbale non dice «la maggior parte dei corsi è gratuita»: si dice la quota del
//    listino di ogni corso (quotaTesto), mai «gratuito» a stima.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const leggi = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

const fp = leggi('fuori-procedura.js');
assert.ok(!/IPC assente o basso, e dalla 3ª in poi/.test(fp.replace(/\n\s*/g, ' ')), 'fuori procedura: regola per accesso superata');
assert.ok(/archivia il cantiere quando la visita non trova rilievi, o alla 2ª visita del ciclo con IPC basso/.test(fp), "l'avviso spiega la regola del ciclo");

const aiuto = leggi('aiuto.js');
assert.ok(!/fatture dei tecnici da approvare/.test(aiuto), 'nuvoletta: il Coordinatore non approva più le fatture');
assert.ok(/fatture dei tecnici ferme per verbali da sistemare/.test(aiuto));

const sv = leggi('supabase/functions/send-verbale/index.ts');
assert.ok(!/maggior parte dei corsi di sicurezza/.test(sv), 'mail del verbale: niente «gratuito» generico');
assert.ok(/ciascuna con la quota del listino per la Vostra impresa/.test(sv));
assert.ok(/function quotaTesto\(/.test(sv), 'la quota vera resta per ogni corso');

console.log('testi-regole-vigenti: ok');
