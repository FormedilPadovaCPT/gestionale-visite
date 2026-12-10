// (10/12/2026) Cantieri critici: il parere dei componenti della Commissione Sicurezza.
// Il consigliere apre dal link della mail il caso passato alla Commissione e dà un parere;
// la decisione resta solo del Presidente. Prova sul testo del codice.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const dz = fs.readFileSync(path.join(__dirname, '..', 'direzione.js'), 'utf8');
const idx = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('i ruoli chiedono al database se si è della Commissione', () => {
  assert.match(dz, /'is_presidente', 'is_commissione'\]/);
});

test('il consigliere ha i pulsanti del parere, che chiamano la funzione del parere e non quella della decisione', () => {
  assert.match(dz, /const perCommissione = R\.commissione && !R\.direttore && !R\.presidenza;/);
  assert.match(dz, /perCommissione\s*\?\s*await sb\.rpc\('s_critico_parere_commissione'/);
  const blocco = dz.slice(dz.indexOf(': perCommissione ? `'), dz.indexOf("Si risponde da dove si gestisce il caso"));
  assert.ok(blocco.includes('Parere: segnalare') && blocco.includes('Parere: non segnalare'));
  assert.ok(!blocco.includes('Decido di'), 'il consigliere non decide');
});

test('la cronologia dice di chi è il parere', () => {
  assert.match(dz, /Parere di un componente della Commissione Sicurezza/);
});

test('il link #critico-<id> si apre anche per il consigliere', () => {
  assert.match(idx, /else if\(_hc&&S\.carica==='consigliere'\)\{navTo\('dashboard'\);[^\n]*apriCritico\(Number\(_hc\[1\]\)\)/);
});
