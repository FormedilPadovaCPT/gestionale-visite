// node test/controllo-esiti-registrati.test.cjs
// (03/12/2026, chiesto dall'utente) I VERBALI «DA DECIDERE» FERMANO LA FATTURA ANCHE NEL DATABASE.
// La fattura 61 di Caon era ferma nella Zona Coordinatore per sei verbali che il controllo segnala e su cui
// nessuno aveva deciso, ma nell'app segreteria «Approva» era acceso: il controllo gira nel browser e il database
// non lo vedeva. Ora chi esegue il controllo ne scrive l'esito (visite_controllo_esiti) e il database conta il
// verbale segnalato e mai deciso fra le pendenze. Nella Zona Coordinatore «Verbali da sistemare» sta subito sotto
// le fatture ferme, e le questioni per il Direttore scendono prima della chat del team.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const leggi = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
const html = leggi('index.html');
const js = leggi('questioni-verbali.js');
const rv = leggi('riepilogo-verbali.js');
const sql = leggi(path.join('supabase', 'sql', '2026_12_03_controllo_verbali_esiti.sql'));

const Q = require(path.join(dir, 'questioni-verbali.js'));

/* ── che cosa si registra ── */
const r = {
  esaminatiIds: ['a', 'b', 'c'],
  daSistemare: [
    { visita: { visita_id: 'a', nr_verbale: '0066' }, avvisi: [{ chi: 'ritorno-non-dovuto', testo: 'ritorno non previsto' }] },
    { visita: { visita_id: 'c', nr_verbale: '0091' }, avvisi: [{ chi: 'errore', testo: 'Non sono riuscito a controllare questo verbale: rete' }] },
  ],
};
const e = Q.esitiDaRegistrare(r);
assert.deepStrictEqual(e.map((x) => x.visita_id), ['a', 'b'], 'si registrano i verbali guardati, anche quelli senza avvisi');
assert.deepStrictEqual(e[0].avvisi, [{ chi: 'ritorno-non-dovuto', testo: 'ritorno non previsto' }], 'con i loro avvisi');
assert.deepStrictEqual(e[1].avvisi, [], 'il verbale a posto si registra con l\'elenco vuoto: è quello che sblocca l\'approvazione');
assert.ok(!e.some((x) => x.visita_id === 'c'), 'il verbale che il controllo non è riuscito a guardare NON si registra: resta «non controllato» e il database rifiuta l\'approvazione');
assert.deepStrictEqual(Q.esitiDaRegistrare({}), [], 'senza verbali, niente da registrare');
assert.deepStrictEqual(Q.esitiDaRegistrare(null), [], 'e niente errori');

/* ── chi lo registra ── */
assert.ok(/r\.esaminatiIds = dati\.visite\.map/.test(rv), 'analizzaVisite dice quali verbali ha guardato');
const cf = js.slice(js.indexOf('async function controllaFattura'), js.indexOf('async function controllaFattura') + 1600);
assert.ok(/rpc\('visite_controllo_registra'/.test(cf), 'controllaFattura scrive l\'esito nel database');
assert.ok(/if \(eReg\) throw/.test(cf), 'e se non ci riesce lo dice, invece di passare oltre');
assert.ok(cf.indexOf('visite_controllo_registra') < cf.indexOf('await leggi(ids)'), 'prima registra, poi legge le questioni');

/* ── la Zona Coordinatore: il database è la sola fonte di ciò che ferma una fattura ── */
const lf = html.slice(html.indexOf('async function loadFattureCoord'), html.indexOf('window.loadFattureCoord=loadFattureCoord'));
/* (04/12/2026) il giro sta in QuestioniVerbali.fattureFerme, lo stesso del numero di Oggi */
const ff = js.slice(js.indexOf('function fattureFerme'), js.indexOf('const api ='));
assert.ok(/fattureFerme\('zona coordinatore'\)/.test(lf) && ff.indexOf('controllaFattura(f.id, origine)') > 0, 'il controllo gira per ogni fattura e registra');
assert.ok(ff.indexOf('controllaFattura(f.id') < ff.indexOf("rpc('fattura_questioni_aperte'"), 'prima il controllo, poi la lettura dal database');
assert.ok(!/daDecidere\[r\.id\]=/.test(lf), 'i verbali da decidere non si contano più due volte (nel browser e nel database)');
assert.ok(/\^da decidere:/.test(lf), 'nel riquadro i «da decidere» restano distinti dalle altre pendenze');

/* ── l'ordine dei riquadri ── */
const pos = (id) => html.indexOf(`id="${id}"`);
assert.ok(pos('dash-fatture') > 0 && pos('dash-riepilogo-verbali') > pos('dash-fatture'), '«Verbali da sistemare» sotto le fatture ferme');
assert.ok(pos('dash-critici') > pos('dash-riepilogo-verbali'), 'i cantieri critici dopo i verbali da sistemare');
assert.ok(pos('adm-decisioni') > pos('adm-visite-mese') && pos('adm-decisioni') < pos('adm-chat-membri'), 'le questioni per il Direttore subito prima della chat del team');
/* (03/12/2026) le versioni almeno quelle del 03/12 mattina: dopo si alzano, e il test non va riscritto a ogni giro */
const ver = (f) => +((html.match(new RegExp(`<script src="${f}\\.js\\?v=(\\d+)"></script>`)) || [])[1] || 0);
assert.ok(ver('questioni-verbali') >= 3 && ver('riepilogo-verbali') >= 5, 'versioni degli script aggiornate');

/* ── il database ── */
assert.ok(/create table if not exists public\.visite_controllo_esiti/.test(sql), 'la tabella degli esiti');
assert.ok(/not exists \(select 1 from public\.visite_questioni q where q\.visita_id = c\.visita_id\)/.test(sql), 'una qualunque decisione toglie il verbale dalle pendenze (come nonDecisi)');
assert.ok(/fattura_verbali_da_controllare\(new\.id\)/.test(sql) && /new\.stato = 'approvata'/.test(sql), 'per approvare serve il controllo registrato dopo l\'ultima modifica del verbale');
assert.ok(/is_coordinatore\(\) or public\.is_segreteria\(\)\) then\s*\n\s*raise exception 'L''esito del controllo/.test(sql), 'l\'esito lo registrano solo Coordinatore e segreteria');
assert.ok(!/C'è una fattura da approvare/.test(sql) && /Una fattura è ferma per verbali da sistemare/.test(sql), 'l\'avviso al Coordinatore non gli chiede più di approvare');

console.log('controllo-esiti-registrati: ok');
