// node test/mittente-formedil-padova.test.cjs
// (03/12/2026, controllo di coerenza; deciso dall'utente) L'ENTE SI CHIAMA FORMEDIL PADOVA: mittente delle mail del
// verbale, della lista alla Cassa e della relazione di stage, e piè di pagina del PDF del verbale. Il vecchio
// «Formedil Padova CPT» non deve tornare. (Lo storico in tools/verbale_precedente resta com'era.)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const leggi = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const file = [
  'supabase/functions/send-verbale/index.ts',
  'supabase/functions/send-ceiv/index.ts',
  'supabase/functions/send-relazione-stage/index.ts',
  'verbale-pdf.js',
];
for (const f of file) {
  assert.ok(!/Formedil Padova CPT/i.test(leggi(f)), f + ': niente più «Formedil Padova CPT»');
}
for (const f of file.slice(0, 3)) {
  assert.ok(/From: FORMEDIL PADOVA </.test(leggi(f)), f + ': il mittente è FORMEDIL PADOVA');
}
assert.ok(/– FORMEDIL PADOVA`/.test(leggi('verbale-pdf.js')), 'piè di pagina del PDF');
console.log('mittente-formedil-padova: ok');
