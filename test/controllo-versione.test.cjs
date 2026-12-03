// Versione del controllo dei verbali e decisioni superate (03/12/2026, punto B3 del controllo di coerenza).
// 1. Ogni esito registrato porta ControlloVerbale.VERSIONE e il database rifiuta le versioni più vecchie
//    dell'ultima registrata. La versione va alzata a ogni cambio dei controlli: questa prova tiene l'impronta di
//    controllo-verbale.js e riepilogo-verbali.js e cade se cambiano senza che la versione salga.
//    Dopo aver alzato VERSIONE:  node test/controllo-versione.test.cjs --aggiorna
// 2. Una decisione chiusa copre il verbale com'era: modificato dopo la chiusura, torna da decidere.
// Uso: node test/controllo-versione.test.cjs
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const leggi = (...p) => fs.readFileSync(path.join(radice, ...p), 'utf8').replace(/\r\n/g, '\n')
const FILE_IMPRONTA = path.join(__dirname, 'controllo-versione.json')

const CV = require(path.join(radice, 'controllo-verbale.js'))
const Q = require(path.join(radice, 'questioni-verbali.js'))

// ── 1. versione e impronta ──
const impronta = crypto.createHash('md5').update(leggi('controllo-verbale.js') + '\n----\n' + leggi('riepilogo-verbali.js')).digest('hex')
const salvata = JSON.parse(fs.readFileSync(FILE_IMPRONTA, 'utf8'))
assert.ok(Number.isInteger(CV.VERSIONE) && CV.VERSIONE >= 1, 'ControlloVerbale.VERSIONE è un numero')
if (process.argv.includes('--aggiorna')) {
  if (impronta !== salvata.impronta && CV.VERSIONE <= salvata.versione) {
    console.error(`I controlli sono cambiati ma VERSIONE è ancora ${CV.VERSIONE}: alzala in controllo-verbale.js, poi rilancia con --aggiorna.`)
    process.exit(1)
  }
  fs.writeFileSync(FILE_IMPRONTA, JSON.stringify({ versione: CV.VERSIONE, impronta }, null, 2) + '\n')
  console.log(`impronta aggiornata: versione ${CV.VERSIONE}`)
  process.exit(0)
}
assert.ok(CV.VERSIONE >= salvata.versione, 'la versione non scende mai')
assert.ok(impronta === salvata.impronta,
  `controllo-verbale.js o riepilogo-verbali.js sono cambiati: alza VERSIONE in controllo-verbale.js (ora ${CV.VERSIONE}) e lancia «node test/controllo-versione.test.cjs --aggiorna». Le pagine aperte con i controlli di prima non potranno più registrare esiti.`)

// la versione parte con l'esito, e il database la controlla
const qv = leggi('questioni-verbali.js')
assert.ok(qv.includes("p_versione: versione || null") && qv.includes('radice.ControlloVerbale.VERSIONE'), 'gli esiti portano la versione')
const sql = leggi('supabase', 'sql', '2026_12_03_controllo_versione_e_decisioni_superate.sql')
assert.ok(/p_versione is null or p_versione < v_max/.test(sql), 'il database rifiuta le versioni vecchie e quelle senza numero')
assert.ok(sql.includes("drop function if exists public.visite_controllo_registra(jsonb, text);"), 'niente doppia funzione')
const html = leggi('index.html')
assert.ok(html.includes('<script src="controllo-verbale.js?v=3"></script>'), 'pagina col file nuovo')

// ── 2. decisioni superate ──
const visita = (agg) => ({ visita_id: 'V1', updated_at: agg })
const passata = { id: 1, visita_id: 'V1', esito: 'passata', chiusa_il: '2026-11-03T20:48:00Z' }
assert.strictEqual(Q.decisioneSuperata(passata, visita('2026-10-20T14:00:00Z')), false, 'verbale non toccato: la decisione vale')
assert.strictEqual(Q.decisioneSuperata(passata, visita('2026-12-03T10:00:00Z')), true, 'verbale modificato dopo: superata')
assert.strictEqual(Q.decisioneSuperata({ ...passata, esito: 'segnalata' }, visita('2026-12-03T10:00:00Z')), false, 'una questione aperta resta aperta')
assert.strictEqual(Q.decisioneSuperata(passata, { visita_id: 'V1' }), false, 'senza data di modifica non si inventa niente')
const ds = [{ visita: visita('2026-12-03T10:00:00Z'), avvisi: [] }, { visita: { visita_id: 'V2', updated_at: '2026-10-01T00:00:00Z' }, avvisi: [] }]
const per = { V1: passata, V2: { ...passata, visita_id: 'V2' } }
assert.deepStrictEqual(Q.nonDecisi(ds, per).map((x) => x.visita.visita_id), ['V1'], 'torna da decidere solo il verbale modificato')
const h = Q.htmlRiga({ visita: visita('2026-12-03T10:00:00Z'), avvisi: [] }, passata, true)
assert.ok(h.includes('va deciso di nuovo') && h.includes('data-vq-passa') && h.includes('data-vq-segnala'), 'la riga lo dice e offre di decidere')
assert.ok(leggi('riepilogo-verbali.js').includes("ciclo_rientro_giorni, updated_at'"), 'il riepilogo legge la data di modifica')
assert.ok(/coalesce\(q\.chiusa_il, 'infinity'::timestamptz\) >= coalesce\(v\.updated_at, '-infinity'::timestamptz\)/.test(sql), 'stesso criterio nel database')

console.log('controllo-versione: ok')
