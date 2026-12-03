// Rientri dovuti senza i cantieri proposti come finiti (03/12/2026, punto B1 del controllo di coerenza).
// Le Scadenze, il promemoria e la lettera d'incarico tolgono i cantieri con una proposta di chiusura aperta;
// fp_rientri_dovuti (Zona Coordinatore via fp_riepilogo, colonna della segreteria, avviso «rientri della tua zona»)
// deve fare lo stesso. Il file del 03/12 aggiunge la condizione alla definizione del database e si ferma
// se la riga di aggancio non c'è una volta sola; la riga c'è nel sorgente più recente della funzione (02/12).
// Uso: node test/rientri-senza-proposte-chiusura.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const leggi = (...p) => fs.readFileSync(path.join(radice, ...p), 'utf8').replace(/\r\n/g, '\n')

const fix = leggi('supabase', 'sql', '2026_12_03_rientri_senza_proposte_di_chiusura.sql')
assert.ok(fix.includes("pg_get_functiondef('public.fp_rientri_dovuti(text)'::regprocedure)"), 'parte dalla funzione nel database')
assert.ok(/not exists \(select 1 from public\.cantieri_proposte_chiusura pc\s+where pc\.cantiere_id = r\.cantiere_id and pc\.esito is null\)/.test(fix),
  'esclude le proposte aperte, come le Scadenze')
assert.match(fix, /<> 1 then\s+raise exception/, 'se la riga non c\'è una volta sola, si ferma')

// la riga di aggancio sta una volta sola nella definizione più recente
const base = leggi('supabase', 'sql', '2026_12_02_fuori_procedura_accesso_del_verbale.sql')
const corpo = base.slice(base.indexOf('create or replace function public.fp_rientri_dovuti'))
const fine = corpo.indexOf('$function$', corpo.indexOf('$function$') + 1)
const def = corpo.slice(0, fine)
assert.strictEqual(def.split('    and r.g is not null\n').length - 1, 1, 'aggancio presente una volta')
assert.ok(!def.includes('cantieri_proposte_chiusura'), 'la definizione del 02/12 non escludeva le proposte')

// le Scadenze del gestionale usano lo stesso criterio (proposte con esito vuoto)
const pc = leggi('proposte-chiusura.js')
assert.ok(pc.includes(".from('cantieri_proposte_chiusura')") && pc.includes(".is('esito', null)"), 'Scadenze: proposte aperte = esito vuoto')

console.log('rientri-senza-proposte-chiusura: ok')
