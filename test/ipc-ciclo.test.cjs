// node test/ipc-ciclo.test.cjs
// (02/12/2026, chiesto dall'utente) Statistiche: «IPC per visita del ciclo», accanto a «IPC per n° accesso al
// cantiere». Questi controlli tengono fermo che:
//   · la lettura delle visite porta ciclo_visita e il dataset lo tiene (cv);
//   · il grafico conta per 1ª, 2ª, 3ª visita in ordine, con le stesse classi IPC;
//   · le visite senza ciclo non entrano ma si dice quante sono;
//   · la tabella in percentuale fa ogni riga al 100%.
// Ogni controllo è provato anche su una copia rotta apposta: in fondo al file.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

function carica(src) {
  const i = src.indexOf('function _dashRenderCiclo(F){');
  const j = src.indexOf('\nfunction _dashRenderProd(F){', i);
  assert.ok(i > 0 && j > i, 'manca _dashRenderCiclo in index.html');
  const el = { 'ch-ciclo-nota': { textContent: '' }, 'tbl-ciclo': { innerHTML: '' } };
  const grafici = [];
  const fn = new Function('$', '_DASH_C', 'stackTotalPlugin', '_mkChart', src.slice(i, j) + '\nreturn _dashRenderCiclo;')(
    (id) => el[id] || null, { nr: 'v', basso: 'g', medio: 'a', alto: 'r' }, {}, (id, cfg) => grafici.push({ id, cfg }));
  return { fn, el, grafici };
}

function prova(src) {
  assert.ok(/const cols=`[^`]*\bciclo_visita\b/.test(src), 'la lettura delle visite porta ciclo_visita');
  assert.ok(/cv:\(r\.ciclo_visita!=null\?\+r\.ciclo_visita:null\)/.test(src), 'e il dataset lo tiene');
  assert.ok(/_dashRenderAccesso\(F\)\n\s*_dashRenderCiclo\(F\)/.test(src), 'il grafico si disegna subito dopo quello per accesso');
  assert.ok(src.indexOf('id="ch-ciclo"') > src.indexOf('id="ch-accesso"'), 'e sta sotto di lui nella pagina');

  const { fn, el, grafici } = carica(src);
  const F = [];
  const add = (cv, ipc, n) => { for (let k = 0; k < n; k++) F.push({ cv, ipc }); };
  add(2, 'BASSO', 9); add(1, 'BASSO', 53); add(1, 'MEDIO', 23); add(1, 'NR', 42); add(2, 'MEDIO', 3); add(2, 'NR', 5);
  add(3, 'ALTO', 1); add(null, 'NR', 2);
  fn(F);
  const g = grafici.find((x) => x.id === 'ch-ciclo');
  assert.ok(g, 'disegna ch-ciclo');
  assert.deepStrictEqual(g.cfg.data.labels, ['1ª visita', '2ª visita', '3ª visita'], 'in ordine di visita, anche se le righe arrivano mescolate');
  const ds = Object.fromEntries(g.cfg.data.datasets.map((d) => [d.label, d.data]));
  assert.deepStrictEqual(ds['Nessun Rilievo'], [42, 5, 0]);
  assert.deepStrictEqual(ds.Basso, [53, 9, 0]);
  assert.deepStrictEqual(ds.Medio, [23, 3, 0]);
  assert.deepStrictEqual(ds.Alto, [0, 0, 1]);
  assert.ok(/^2 visite senza ciclo/.test(el['ch-ciclo-nota'].textContent), 'le visite senza ciclo non entrano, ma si dice quante sono');
  assert.ok(/<td style="padding:6px 8px">1ª visita<\/td><td>118<\/td><td>35,6%<\/td><td>44,9%<\/td><td>19,5%<\/td><td>0%<\/td><td[^>]*>19,5%<\/td>/.test(el['tbl-ciclo'].innerHTML), 'percentuali della 1ª visita sul suo totale');
  assert.ok(/3ª visita<\/td><td>1<\/td><td>0%<\/td><td>0%<\/td><td>0%<\/td><td>100%<\/td><td[^>]*>100%<\/td>/.test(el['tbl-ciclo'].innerHTML), 'ogni riga al 100%');

  const vuoto = carica(src);
  vuoto.fn([{ cv: null, ipc: 'NR' }]);
  assert.ok(/Nessuna visita con il ciclo/.test(vuoto.el['ch-ciclo-nota'].textContent), 'senza cicli nel periodo lo dice');
  assert.ok(/Nessun dato/.test(vuoto.el['tbl-ciclo'].innerHTML));
}

function deveFallire(che, f) {
  try { f(); } catch (_) { return; }
  throw new Error('la prova non si accorge di: ' + che);
}

prova(html);
deveFallire('visite senza ciclo contate come 1ª', () => prova(html.replace('if(!x.cv){senza++;return}', 'if(!x.cv){senza++}')));
deveFallire('ordine sbagliato', () => prova(html.replace('const L=ord.sort((a,b)=>g[a].n-g[b].n)', 'const L=ord')));
deveFallire('ciclo_visita non letto', () => prova(html.replace('acc_cant,ciclo_visita,tecnico_id', 'acc_cant,tecnico_id')));
deveFallire('percentuale sul totale generale', () => prova(html.replace("pc(r.NR,t)+'</td><td>'+pc(r.BASSO,t)", "pc(r.NR,F.length)+'</td><td>'+pc(r.BASSO,t)")));
console.log('ipc-ciclo: ok');
