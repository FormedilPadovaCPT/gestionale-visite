// L'errore 546 delle notifiche (05/12/2026, controllo di coerenza, sezione C gruppo 6, rapporto 5 BASSA-1).
// L'unico 546 visto era push-visite rimasta 107 secondi ad aspettare un database sovraccarico durante il
// riallineamento di un telefono, finché il server l'ha interrotta. Ora:
//   · ogni chiamata al database ha un tempo massimo (15 secondi), così la funzione risponde lei;
//   · iscrivi, cambio e la verifica di chi chiama leggono l'esito: una lettura non riuscita non è
//     «nessun telefono», «indirizzo sconosciuto» o «account senza ruolo»;
//   · il gestionale riprova il riallineamento una volta, un minuto dopo.
// Uso: node test/push-errori-letti.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const leggi = (...p) => fs.readFileSync(path.join(radice, ...p), 'utf8').replace(/\r\n/g, '\n')
const src = leggi('supabase', 'functions', 'push-visite', 'index.ts')

assert.match(src, /const TEMPO_DB_MS = 15000/, 'tempo massimo per il database')
assert.match(src, /global: \{ fetch: fetchConTempo \}/, 'il client usa il fetch col tempo massimo')
assert.match(src, /AbortSignal\.timeout\(TEMPO_DB_MS\)/)

const iscrivi = src.slice(src.indexOf('async function iscrivi'), src.indexOf('const MOTIVI'))
assert.match(iscrivi, /const \{ data: mie, error: eMie \}/, 'i telefoni iscritti: esito letto')
assert.match(iscrivi, /if \(eMie\) return nonRiuscito/)
assert.match(iscrivi, /if \(ePrec\) return nonRiuscito/)
assert.match(iscrivi, /if \(eVecchio\) return nonRiuscito/)
assert.doesNotMatch(iscrivi, /const \{ data: mie \} =/, 'nessuna lettura senza esito')

const cambio = src.slice(src.indexOf('async function cambio'), src.indexOf('async function cancella'))
assert.match(cambio, /if \(eRiga\) return json\(.*503\)/, 'cambio: lettura non riuscita ≠ indirizzo sconosciuto')

const chi = src.slice(src.indexOf('async function chiChiama'), src.indexOf('async function iscrivi'))
assert.match(chi, /if \(eTec \|\| eRuolo\) throw new Error\('non sono riuscito a verificare chi chiama: '/)

const ntf = leggi('notifiche.js')
const riall = ntf.slice(ntf.indexOf('async function riallinea'), ntf.indexOf('async function disegna'))
assert.match(riall, /if \(!riallineoRitentato\) \{/, 'un secondo tentativo')
assert.match(riall, /setTimeout\(\(\) => \{ riallineata = false; riallinea\(iscr\); \}, 60000\)/)
assert.ok(leggi('index.html').includes('notifiche.js?v=9'), 'versione del file alzata: i telefoni prendono quello nuovo')

console.log('ok — push-visite legge gli esiti e non aspetta il database all\'infinito')
