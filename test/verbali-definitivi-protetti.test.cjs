// Verbali definitivi protetti nel database (04/12/2026, punto B8 del controllo di coerenza).
// Le prove vere sono state fatte sul database in transazione annullata (16 casi, vedi la cronaca del gestionale);
// questa tiene ferme le regole del file SQL, perché una riscrittura non le perda.
// Uso: node test/verbali-definitivi-protetti.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'sql', '2026_12_04_verbali_definitivi_protetti.sql'), 'utf8').replace(/\r\n/g, '\n')

// le funzioni del server e le Edge passano: la protezione vale per chi scrive direttamente
assert.strictEqual((sql.match(/if current_user <> 'authenticated' then return coalesce\(new, old\); end if;/g) || []).length, 2, 'le due protezioni lasciano passare le funzioni del server')
// sul definitivo scrive solo la segreteria
assert.ok(/old\.stato is distinct from 'definitivo'/.test(sql) && /if public\.is_segreteria\(\) then return coalesce\(new, old\); end if;/.test(sql), 'il definitivo lo scrive solo la segreteria')
// un salvataggio che non cambia niente passa, colonna calcolata compresa
assert.ok(/to_jsonb\(new\) - 'updated_at' - 'tipo_accesso_naz'/.test(sql), 'il salvataggio senza cambiamenti passa')
// le triggers prima delle altre (ordine alfabetico)
assert.ok(/create trigger trg_visite_0_definitivo before update or delete on public\.visite/.test(sql))
for (const t of ['visite_checklist', 'visite_lavorazioni', 'visite_imprese_presenti']) {
  assert.ok(new RegExp(`create trigger trg_0_figli_protetti before insert or update or delete on public\\.${t}`).test(sql), `righe di ${t} protette`)
}
// chi modifica: suo tecnico, secondo, segreteria, Coordinatore
assert.ok(/as restrictive for update to authenticated/.test(sql) && /tecnico2_id = \(select public\.mio_tecnico_id\(\)\)/.test(sql), 'solo il suo tecnico, il secondo, la segreteria e il Coordinatore')
// REGRESSIONE della prova del 04/12: senza secondo tecnico il confronto dà NULL e il controllo non scattava
assert.ok(/if not coalesce\(me is not null and \(v\.tecnico_id::text = me or v\.tecnico2_id::text = me\), false\)/.test(sql), 'il confronto col secondo tecnico vuoto non lascia passare')

console.log('verbali-definitivi-protetti: ok')
