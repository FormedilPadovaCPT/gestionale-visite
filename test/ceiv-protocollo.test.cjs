// Le liste per la Cassa Edile passano dal protocollo (03/12/2026, decisione 8 del controllo di coerenza).
// Con un Supabase finto: protocollo in uscita intestato alla Cassa, file nella cartella della Cassa col numero
// nel nome e collegati al protocollo, bozza da send-protocollo, note col testo della mail, .eml scaricato.
// Se qualcosa si rompe dopo il numero, il messaggio dice quale protocollo è stato preso e come finire.
// I due pulsanti non chiamano più send-ceiv. Dati INVENTATI.
// Uso: node test/ceiv-protocollo.test.cjs
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const radice = path.join(__dirname, '..')
const CP = require(path.join(radice, 'ceiv-protocollo.js'))

// browser finto per il download del .eml
const scaricati = []
global.atob = (b) => Buffer.from(b, 'base64').toString('binary')
global.Blob = class { constructor(parti) { this.parti = parti } }
global.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }
global.document = { body: { appendChild: () => {} }, createElement: () => ({ click() { scaricati.push(this.download) }, remove() {} }) }

function finto({ rompi } = {}) {
  const passi = []
  const sb = {
    rpc: async (nome, args) => { passi.push(['rpc', nome, args]); return { data: { id: 77, esercizio: '26-27', numero: 210 }, error: null } },
    functions: { invoke: async (nome, { body }) => {
      passi.push(['fn', nome, body])
      if (nome === 'allegati-protocollo' && body.action === 'cartella') return { data: { id: 'CEIV', mancante: null }, error: null }
      if (nome === 'allegati-protocollo' && body.action === 'crea_cartella') return { data: { id: 'LISTE' }, error: null }
      if (nome === 'allegati-protocollo' && body.action === 'upload') {
        if (rompi === 'upload') return { data: { error: 'quota' }, error: null }
        const punto = body.filename.lastIndexOf('.')
        return { data: { drive_file_id: 'F' + passi.length, file_name: body.filename.slice(0, punto) + '_Prot_' + body.codice.replace(/^Prot_/, '') + body.filename.slice(punto), dimensione: 10 }, error: null }
      }
      if (nome === 'send-protocollo') return { data: { eml: Buffer.from('eml').toString('base64'), nomeFile: 'bozza.eml', oggetto: 'FORMEDIL Padova -AREA SICUREZZA E SALUTE- Lista … Prot. 210', allegati: ['a.xlsx', 'b.pdf'] }, error: null }
      return { data: null, error: { message: 'inatteso ' + nome } }
    } },
    from: (t) => ({
      insert: async (r) => { passi.push(['insert', t, r]); return { error: null } },
      update: (r) => ({ eq: async (c, v) => { passi.push(['update', t, r, v]); return { error: null } } }),
    }),
  }
  return { sb, passi }
}

const base = { tipo: 'visite', to: ['cassa@esempio.invalid'], cc: [], dal: '2026-10-01', al: '2026-11-30', periodo: '01/10/2026 – 30/11/2026', n: 12,
  oggiIso: '2026-12-03', email: 'segreteria@esempio.invalid',
  allegati: [{ ext: 'xlsx', b64: 'QQ==', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, { ext: 'pdf', b64: 'QQ==', mime: 'application/pdf' }] }

;(async () => {
  // 1. nomi dei file e testo
  assert.strictEqual(CP.nomeFile('visite', '2026-10-01', '2026-11-30', 'xlsx', '2026-12-03'), '2026_12_03_ELEN_Formedil-Padova_lista-visite-cantieri-CNCE_2026-10-01_2026-11-30.xlsx')
  assert.strictEqual(CP.nomeFile('imprese', '1900-01-01', '2026-11-30', 'pdf', '2026-12-03'), '2026_12_03_ELEN_Formedil-Padova_imprese-per-cantiere-visitato_inizio_2026-11-30.pdf')
  assert.ok(CP.noteDaMail({ to: ['x@y.it'], oggetto: 'O', messaggio: 'M' }).startsWith('Da: '), 'note: «Da:» in testa')
  assert.strictEqual(CP.codice({ esercizio: '26-27', numero: 5 }), 'Prot_26-27_0005')

  // 2. il giro completo, nell'ordine
  const { sb, passi } = finto()
  const r = await CP.prepara({ sb, ...base })
  assert.strictEqual(r.codice, 'Prot_26-27_0210')
  const [p0] = passi
  assert.deepStrictEqual([p0[0], p0[1]], ['rpc', 's_crea_protocollo'], 'prima il protocollo')
  const p = p0[2].p
  assert.strictEqual(p.direzione, 'OUT'); assert.strictEqual(p.impresa_id, '80006710281'); assert.strictEqual(p.mezzo, 'e-mail')
  assert.strictEqual(p.tipo_doc_id, 17); assert.strictEqual(p.tipo_doc_txt, 'Informazioni')
  assert.ok(p.note.startsWith('Da: ') && p.note.includes('cassa@esempio.invalid'), 'note già col testo della mail')
  const cart = passi.find((x) => x[1] === 'allegati-protocollo' && x[2].action === 'cartella')
  assert.strictEqual(cart[2].percorso, '2_AREE/Enti/CEIV')
  const sotto = passi.find((x) => x[2] && x[2].action === 'crea_cartella')
  assert.strictEqual(sotto[2].nome, 'Liste inviate alla Cassa'); assert.strictEqual(sotto[2].parent_id, 'CEIV')
  const up = passi.filter((x) => x[2] && x[2].action === 'upload')
  assert.strictEqual(up.length, 2); up.forEach((u) => { assert.strictEqual(u[2].codice, 'Prot_26-27_0210'); assert.strictEqual(u[2].parent_id, 'LISTE') })
  const all = passi.filter((x) => x[0] === 'insert' && x[1] === 's_prot_allegati')
  assert.strictEqual(all.length, 2); assert.strictEqual(all[0][2].principale, true); assert.strictEqual(all[1][2].principale, false)
  assert.ok(all[0][2].nome.endsWith('_Prot_26-27_0210.xlsx'), 'nome col numero di protocollo')
  const bz = passi.find((x) => x[1] === 'send-protocollo')
  assert.strictEqual(bz[2].modo, 'protocollato'); assert.strictEqual(bz[2].azione, 'bozza'); assert.strictEqual(bz[2].protocolloId, 77)
  assert.strictEqual(bz[2].driveFileIds.length, 2)
  assert.ok(passi.findIndex((x) => x[1] === 'send-protocollo') > passi.findIndex((x) => x[1] === 's_prot_allegati'), 'la bozza dopo gli allegati')
  assert.ok(passi.some((x) => x[0] === 'insert' && x[1] === 's_prot_invii'), 'preparazione registrata')
  const nt = passi.find((x) => x[0] === 'update' && x[1] === 's_protocollo')
  assert.ok(nt[2].note.startsWith('Da: ') && nt[2].note.includes('Allegati: a.xlsx; b.pdf'), 'note finali col testo della mail')
  assert.deepStrictEqual(scaricati, ['bozza.eml'], 'eml scaricato')

  // 3. rotto dopo il numero: si dice quale protocollo e come finire, la bozza non parte
  const rotto = finto({ rompi: 'upload' })
  await assert.rejects(CP.prepara({ sb: rotto.sb, ...base }), /Protocollo Prot_26-27_0210 preso, ma .*app segreteria/)
  assert.ok(!rotto.passi.some((x) => x[1] === 'send-protocollo'), 'senza file non si prepara la bozza')

  // 4. i due pulsanti passano di qui, non da send-ceiv; il file è caricato e pubblicato
  const esp = fs.readFileSync(path.join(radice, 'esportazioni.js'), 'utf8')
  assert.ok(!esp.includes("invoke('send-ceiv'"), 'niente più invio diretto')
  assert.strictEqual((esp.match(/await _ceivProtocolla\(\{ tipo:'(visite|imprese)'/g) || []).length, 2, 'tutti e due i pulsanti')
  assert.ok(/if\(!window\.__isSegreteria\) throw/.test(esp), 'solo la segreteria')
  const html = fs.readFileSync(path.join(radice, 'index.html'), 'utf8')
  assert.ok(html.includes('<script src="ceiv-protocollo.js?v=1"></script>'))
  const wf = fs.readFileSync(path.join(radice, '.github', 'workflows', 'deploy-pages.yml'), 'utf8')
  assert.ok(wf.includes("- 'ceiv-protocollo.js'") && wf.includes(' ceiv-protocollo.js '), 'pubblicato su Pages')

  console.log('ceiv-protocollo: ok')
})().catch((e) => { console.error(e); process.exit(1) })
