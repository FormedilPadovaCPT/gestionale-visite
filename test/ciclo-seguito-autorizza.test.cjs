// Seguito di un ciclo fermo (03/12/2026, decisione 6 del controllo di coerenza): solo «visite 4ª e 5ª» e «serie»
// autorizzano i ritorni a 22 giorni; «conferenza» e «Commissione» no. La riga dell'autorizzazione sta in due
// funzioni SQL (ciclo_proposta e ciclo_ricalcola_lotto); il file del 03/12 le riscrive e deve trovare la riga
// vecchia una volta per funzione nel sorgente del 20/10. Il testo d'aiuto di «Decido» deve dire la stessa cosa.
// Uso: node test/ciclo-seguito-autorizza.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const leggi = (...p) => fs.readFileSync(path.join(radice, ...p), 'utf8').replace(/\r\n/g, '\n')

const VECCHIA = "in ('visite_4_5', 'serie', 'conferenza', 'commissione')"
const NUOVA = "in ('visite_4_5', 'serie')"

// 1. Il file del 03/12 sostituisce la riga vecchia con la nuova, in tutte e due le funzioni, e si ferma se non la trova
const fix = leggi('supabase', 'sql', '2026_12_03_ciclo_conferenza_commissione_senza_ritorni.sql')
assert.ok(fix.includes(`vecchio text := $x$${VECCHIA}$x$`), 'riga vecchia cercata')
assert.ok(fix.includes(`nuovo text := $x$${NUOVA}$x$`), 'riga nuova senza conferenza e Commissione')
assert.ok(fix.includes("'public.ciclo_proposta(text, date, text, text[], text[], text, integer, text)'"), 'ciclo_proposta')
assert.ok(fix.includes("'public.ciclo_ricalcola_lotto(text)'"), 'ciclo_ricalcola_lotto')
assert.match(fix, /<> 1 then\s+raise exception/, 'se la riga non c\'è una volta sola, si ferma')

// 2. Nel sorgente del 20/10 la riga vecchia c'è: è quella che il 03/12 corregge (una in ciascuna funzione)
const base = leggi('supabase', 'sql', '2026_10_20d_cicli_visita.sql')
const quante = base.split(VECCHIA).length - 1
assert.ok(quante >= 1, 'la riga vecchia sta nel sorgente del 20/10')

// 3. Il testo d'aiuto di «Decido» dice che autorizzano solo visite 4ª-5ª e serie
const js = leggi('cicli-visita.js')
assert.ok(js.includes('le visite 4ª e 5ª e le serie autorizzano i ritorni, la Commissione apre una questione'), 'testo d\'aiuto')

// 4. Un ciclo con conferenza o Commissione resta fermo: sta fra i fermi con Risolto / Non risolto, non si ripete «in percorso»
assert.ok(fix.includes("c.stato not in ('chiuso', 'fermo') and c.percorso is not null"), 'cicli_coord: in percorso senza i fermi')
assert.ok(js.includes("fermi.map((c) => rigaCiclo(c, btnPerc(c) + (c.percorso && c.percorso !== 'nessuno' ? ' ' + btnEsito(c) : '')))"), "fermi con l'esito del percorso")

console.log('ciclo-seguito-autorizza: ok')
