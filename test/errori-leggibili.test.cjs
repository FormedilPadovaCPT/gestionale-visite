// node test/errori-leggibili.test.cjs
// (01/12/2026, regola dell'utente) quando l'app ferma o avvisa il tecnico dice il perché: anche gli errori tecnici in
// inglese del browser e del database arrivano col motivo in italiano davanti e il testo originale in coda.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const E = require(path.join(dir, 'errori-leggibili.js'));
const html = fs.readFileSync(process.env.INDEX_HTML || path.join(dir, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

const casi = [
  ['Errore: TypeError: Failed to fetch', 'rete'],
  ['Errore: Load failed', 'rete'],
  ['NetworkError when attempting to fetch resource.', 'rete'],
  ['Errore: JWT expired', 'sessione'],
  ['new row violates row-level security policy for table "visite"', 'permesso'],
  ['permission denied for table imprese', 'permesso'],
  ['duplicate key value violates unique constraint "visite_nr_verbale_key"', 'doppione'],
  ['insert or update on table "visite" violates foreign key constraint "visite_impresa_id_fkey"', 'riferimento'],
  ['null value in column "cantiere_id" of relation "visite" violates not-null constraint', 'obbligatorio'],
  ['invalid input syntax for type date: ""', 'formato'],
  ['new row for relation "visite" violates check constraint "visite_ipc_check"', 'formato'],
  ['canceling statement due to statement timeout', 'tempo'],
  ['Could not find the function public.chiudi_verbale(p_visita_id) in the schema cache', 'versione'],
];
for (const [m, chi] of casi) {
  const s = E.spiega(m);
  assert.ok(s && s.chi === chi, `«${m}» → ${chi} (trovato ${s && s.chi})`);
  const out = E.conSpiegazione(m);
  assert.ok(out.startsWith(s.perche) && out.endsWith('(Messaggio del sistema: ' + m + ')'), 'il perché davanti, il testo originale in coda: ' + out);
  assert.strictEqual(E.conSpiegazione(out), out, 'già spiegato: non si spiega due volte');
}
// i messaggi italiani dell'app e del database restano come sono, anche con numeri che somigliano a codici
for (const m of [
  'L\'incarico n. 429 è assegnato a un altro tecnico: non puoi agganciarlo alla tua visita.',
  'Verbale CPT/26_27/0504 salvato come bozza',
  'Numero verbale già usato da un’altra visita',
  'Questa pagina del gestionale non è aggiornata e da qui il verbale non si può chiudere.',
  'Seleziona un cantiere (Tab Cantiere)',
  'Visita del 23505',
  '',
]) {
  assert.strictEqual(E.spiega(m), null, 'nessuna spiegazione per: ' + m);
  assert.strictEqual(E.conSpiegazione(m), m);
}
// toast() passa errori e avvisi da qui, li tiene a lungo e li chiude al tocco
assert.ok(html.includes('<script src="errori-leggibili.js?v='), 'il modulo è caricato');
assert.ok(html.indexOf('<script src="errori-leggibili.js?v=') < html.indexOf('function toast('), 'prima di chi lo usa');
assert.ok(/function toast\(msg,type='',ms=3500\)\{if\(\(type==='err'\|\|type==='warn'\)&&window\.ErroriLeggibili\)\{const _m=ErroriLeggibili\.conSpiegazione\(msg\)/.test(html), 'toast spiega errori e avvisi tecnici');
assert.ok(/if\(type==='err'\)ms=Math\.max\(ms,8000\)/.test(html) && /t\.addEventListener\('click',\(\)=>t\.remove\(\)\)/.test(html), 'un errore resta almeno 8 secondi e si chiude al tocco');
{
  // la prova vera: toast() con un errore di rete mostra il perché
  const n0 = html.indexOf('function toast(');
  const corpo = html.slice(n0, html.indexOf('\n', n0));
  const area = { figli: [], appendChild(t) { this.figli.push(t); } };
  const ctx = { window: { ErroriLeggibili: E }, ErroriLeggibili: E, $: () => area, setTimeout: (f, ms) => { ctx.ms = ms; },
    document: { createElement: () => ({ addEventListener() {}, remove() {} }) } };
  require('vm').runInNewContext(corpo + '\ntoast("Errore: Failed to fetch","err")', ctx);
  assert.ok(/^Connessione assente/.test(area.figli[0].textContent), 'il tecnico legge il perché: ' + area.figli[0].textContent);
  assert.ok(ctx.ms >= 12000, 'e ha il tempo di leggerlo');
  require('vm').runInNewContext(corpo + '\ntoast("Visita salvata come bozza","ok")', ctx);
  assert.strictEqual(area.figli[1].textContent, 'Visita salvata come bozza', 'i messaggi normali non cambiano');
}
// il ciclo di visita: l'avviso dice perché il verbale non si chiude e che cosa propone il programma
const cicli = fs.readFileSync(path.join(dir, 'cicli-visita.js'), 'utf8');
assert.ok(cicli.includes("il verbale resta bozza finché non rispondi") && cicli.includes("(_prop.motivo ? ' (' + _prop.motivo + ')' : '')"), 'l\'avviso del ciclo dice il perché');
console.log('errori-leggibili: ok');
