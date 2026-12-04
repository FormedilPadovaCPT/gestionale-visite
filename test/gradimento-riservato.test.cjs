// Gradimento del singolo tecnico riservato (04/12/2026, punto B7 del controllo di coerenza).
// Il database rifiuta il gradimento di un altro tecnico a chi non è Coordinatore o segreteria;
// la pagina Statistiche riconosce quel rifiuto e dice la regola, invece di «non sono riuscito a leggere».
// Uso: node test/gradimento-riservato.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const leggi = (...p) => fs.readFileSync(path.join(radice, ...p), 'utf8').replace(/\r\n/g, '\n')

const sql = leggi('supabase', 'sql', '2026_12_04_gradimento_per_tecnico_riservato.sql')
assert.ok(/p_tecnico is not null and p_tecnico is distinct from public\.mio_tecnico_id\(\)::text/.test(sql), 'si controlla chi chiede')
assert.ok(/not \(public\.is_coordinatore\(\) or public\.is_segreteria\(\)\)/.test(sql), 'Coordinatore e segreteria vedono tutti')
const m = sql.match(/raise exception ''(Il gradimento di un singolo tecnico[^']*)''/)
assert.ok(m, 'il rifiuto è un errore, non un elenco vuoto')

const html = leggi('index.html')
const riga = html.split('\n').find((r) => r.includes('const _gradRiservato='))
assert.ok(riga, 'la pagina riconosce il rifiuto')
const re = new RegExp(riga.match(/\/(gradimento di un singolo tecnico)\//)[1])
assert.ok(re.test(m[1]), 'la pagina riconosce proprio il messaggio del database')
assert.ok(html.includes('Togli il filtro sul tecnico per vedere quello di tutto'), 'la pagina dice che cosa fare')

console.log('gradimento-riservato: ok')
