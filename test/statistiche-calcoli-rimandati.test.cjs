/* 22/12/2026 — i calcoli pesanti delle Statistiche partono solo quando si vedono, e una volta sola */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const leggi = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = leggi('index.html'), veste = leggi('veste-v2.js');
const pezzo = html.slice(html.indexOf('let _dashDaFare='), html.indexOf('function applyDashFilters(){'));

let timer = [], n = 0;
const ctx = { setTimeout: (f) => { timer.push({ id: ++n, f }); return n; }, clearTimeout: (id) => { timer = timer.filter((t) => t.id !== id); } };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(pezzo, ctx);
const scatta = () => { const t = timer; timer = []; t.forEach((x) => x.f()); };
const fatti = [];

// tre cambi di filtro di fila: parte solo l'ultimo
['a', 'b', 'c'].forEach((x) => ctx._dashCalcoli(() => fatti.push(x)));
assert.deepStrictEqual(fatti, [], 'non parte subito');
scatta(); assert.deepStrictEqual(fatti, ['c']);
ctx.dashCalcoliParti(); assert.deepStrictEqual(fatti, ['c'], 'tornare ai grafici senza aver cambiato filtro non rifà i conti');

// in una sottopagina aspettano, e tornando ai grafici partono con l'ultimo filtro
ctx.__statSottopagina = true;
ctx._dashCalcoli(() => fatti.push('d')); scatta();
ctx._dashCalcoli(() => fatti.push('e')); scatta();
assert.deepStrictEqual(fatti, ['c'], 'in una sottopagina non parte niente');
ctx.__statSottopagina = false; ctx.dashCalcoliParti();
assert.deepStrictEqual(fatti, ['c', 'e'], 'al ritorno parte una volta sola');
scatta(); assert.deepStrictEqual(fatti, ['c', 'e']);

// i quattro calcoli stanno tutti lì dentro, e la veste dice quando si è in una sottopagina
const dentro = html.slice(html.indexOf('  _dashCalcoli(()=>{'), html.indexOf("  if($('fd-count'))$('fd-count').textContent=F.length"));
for (const f of ['_dashRenderMacro(', '_dashRenderVoci(', '_dashRenderGradimento(', '_dashLoadVer(']) assert.ok(dentro.includes(f), f);
const pill = veste.slice(veste.indexOf('function pilloleStatistiche()'), veste.indexOf('function pagine(view)'));
assert.ok(/window\.__statSottopagina = com;\n\s+if \(!com && window\.dashCalcoliParti\) window\.dashCalcoliParti\(\);/.test(pill));

// il database: le voci si leggono una volta, le regole di visibilità restano
const sql = leggi('supabase/sql/2026_12_22d_dash_ver_macroaree_leggere.sql');
assert.strictEqual(sql.split('voci as materialized').length, 3);
assert.strictEqual(sql.split('where (select public.is_personale()) and v.elimina is distinct from 1').length, 3);
assert.strictEqual(sql.split('not vis.s or v.tecnico_id = vis.me or v.tecnico2_id = vis.me or v.cantiere_id = any(vis.cx)').length, 3);
console.log('ok statistiche-calcoli-rimandati');
