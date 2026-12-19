// Supabase Edge Function – send-rapporto-consulenza
//
// ARCHIVIA E INVIA IL RAPPORTO DI CONSULENZA (19/12/2026).
//
// Il tecnico la attiva dal gestionale con «Definitivo e invia», come fa con il
// verbale: la funzione deposita il PDF nel vault (s_config.consulenze_cartella,
// sottocartella dell'esercizio ES_aaaa-aaaa) e manda la mail con Gmail dalla
// casella dell'ufficio, con risposta al tecnico.
//
// Il rapporto ha una numerazione propria per esercizio e NON prende il protocollo
// in uscita (decisione dell'utente del 19/12/2026, come i verbali): il numero lo
// ha già dato consulenza_definitivo, qui si legge.
//
// DESTINATARI DAL DATABASE, NON DAL BROWSER: le persone spuntate «riceve» del
// rapporto. In copia l'ufficio (s_config.consulenze_cc), il Coordinatore
// (s_config.coordinatore_email), il tecnico e, se il seguito proposto è la
// formazione, l'Ufficio corsi (s_config.ufficio_corsi_email).
//
// Chi può chiamarla: un utente del personale che VEDE il rapporto (la lettura si
// fa con il suo accesso, quindi decide la policy della tabella) e solo se il
// rapporto è definitivo.
//
// RIAPERTURA E RETTIFICA (19/12/2026, chiesto dall'utente): la segreteria riapre
// un rapporto definitivo (consulenza_riapri), il tecnico lo corregge e con
// «Definitivo e invia» riparte come RETTIFICA: stesso numero, versione +1. La mail
// lo dice, elenca le sezioni cambiate e arriva anche a chi aveva ricevuto la
// versione di prima. Ogni invio resta in consulenze_rapporti_invii.
//
// FOTO E ALLEGATI SU DRIVE, NON SU SUPABASE (19/12/2026, chiesto dall'utente):
// la stessa funzione, con «azione», carica un file nella cartella del rapporto
// (vault: <esercizio>/allegati/), lo restituisce per il PDF o la miniatura e lo
// cestina se lo si toglie dalla bozza. I file non hanno link pubblico. Le foto
// vanno nel PDF, i documenti spuntati «alla mail» in allegato alla mail.
//
// Secret: GOOGLE_SERVICE_ACCOUNT_JSON (lo stesso di send-verbale)
// Scope DWD: gmail.send, drive

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getToken } from '../_shared/google.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const utf8ToBase64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin)
}
const toBase64Url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
const wrapBase64 = (b64: string, w = 76) => {
  const out: string[] = []
  for (let i = 0; i < b64.length; i += w) out.push(b64.slice(i, i + w))
  return out.join('\r\n')
}
const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const dIt = (s: string | null | undefined) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '')
const emailOk = (s: unknown) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim())

async function risolviCartella(token: string, percorso: string): Promise<string | null> {
  let padre: string | null = null
  for (const nome of percorso.split('/').map((s) => s.trim()).filter(Boolean)) {
    const q = `name='${nome.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
      + (padre ? ` and '${padre}' in parents` : '')
    const u = 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q)
      + '&fields=files(id,name)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true'
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
    const d = await r.json()
    const trovata = d.files?.[0]?.id
    if (!trovata) return null
    padre = trovata
  }
  return padre
}

async function creaCartella(token: string, padre: string, nome: string): Promise<string> {
  const q = `name='${nome}' and mimeType='application/vnd.google-apps.folder' and trashed=false and '${padre}' in parents`
  const u = 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q)
    + '&fields=files(id)&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true'
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
  const d = await r.json()
  if (d.files?.[0]?.id) return d.files[0].id
  const c = await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: 'application/vnd.google-apps.folder', parents: [padre] }),
  })
  const cd = await c.json()
  if (!cd.id) throw new Error('Cartella non creata: ' + JSON.stringify(cd).slice(0, 200))
  return cd.id
}

/* '26-27' → 'ES_2026-2027', la forma delle cartelle d'esercizio del vault */
const cartellaEsercizio = (es: string) => {
  const [a, b] = String(es || '').split('-')
  return a && b ? `ES_20${a}-20${b}` : 'ES_senza-esercizio'
}

/* ── foto e allegati ── */
export const MAX_FILE = 8 * 1024 * 1024          // un file, già ridotto dal browser per le foto
export const MAX_MAIL = 18 * 1024 * 1024         // PDF + documenti in allegato: Gmail ne regge 25 col base64
export const MAX_FOTO = 20, MAX_DOC = 10
const EST_DOC = /\.(pdf|docx?|xlsx?|odt|ods|txt|csv|jpe?g|png)$/i
const EST_VIETATE = /\.(exe|js|scr|vbs|jar|bat|cmd|hta|wsf|com|pif|msi|ps1|lnk)$/i
export function nomeAllegatoValido(tipo: string, nome: string, mime: string) {
  const n = String(nome || '').trim()
  if (!n || n.length > 150 || /[\\/:*?"<>|]/.test(n)) return false
  if (EST_VIETATE.test(n)) return false
  if (tipo === 'foto') return /^image\/(jpeg|png)$/.test(String(mime || ''))
  return EST_DOC.test(n)
}
const b64DaBytes = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
const esercizioDi = (d: string | null) => {
  const x = d ? new Date(d + 'T12:00:00') : new Date()
  const a = x.getMonth() >= 9 ? x.getFullYear() : x.getFullYear() - 1
  return String(a).slice(2) + '-' + String(a + 1).slice(2)
}
const nomeCartellaRapporto = (r: Record<string, any>) =>
  'r' + r.id + '_' + (String(r.impresa || 'impresa').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'impresa')

/* Le frasi della mail: un incontro o una risposta, non una visita (disegno del 19/12/2026) */
export function testoMail(r: Record<string, any>, persone: Record<string, any>[], tecnico: Record<string, any>, inc: Record<string, any>,
  rett?: { dataPrima?: string | null, modifiche?: string[], nota?: string | null } | null) {
  const num = `n. ${r.numero}/${r.esercizio}`
  const impresa = r.impresa || inc?.impresa || ''
  const dest = persone.filter((p) => p.riceve && emailOk(p.email))
  const saluto = dest.length === 1
    ? `Gentile ${[dest[0].nome, dest[0].cognome].filter(Boolean).join(' ')},`
    : 'Gentili Signori,'
  const seg = r.seguito || {}
  const frasi: string[] = []
  let oggetto: string
  if (r.tipo === 'quesito') {
    oggetto = `FORMEDIL Padova -AREA SICUREZZA E SALUTE- Risposta al Vostro quesito – consulenza ${num}`
    const quando = inc?.data_richiesta ? ` del ${dIt(inc.data_richiesta)}` : ''
    frasi.push(r.modo_risposta === 'telefono'
      ? `come anticipato al telefono, in allegato trovate per iscritto la risposta al Vostro quesito${quando}.`
      : `in allegato trovate la risposta al quesito che ci avete inviato${quando}.`)
  } else {
    oggetto = `FORMEDIL Padova -AREA SICUREZZA E SALUTE- Rapporto di consulenza ${num}${impresa ? ' – ' + impresa : ''}`
    const dove = r.luogo === 'sede_impresa' ? ` presso la Vostra sede${r.comune ? ' di ' + r.comune : ''}`
      : r.luogo === 'cantiere' ? ` presso il cantiere${r.indirizzo ? ' di ' + r.indirizzo : ''}${r.comune ? (r.indirizzo ? ', ' : ' di ') + r.comune : ''}`
      : r.luogo === 'sede_formedil' ? ' presso la nostra sede'
      : r.luogo === 'distanza' ? ', tenuto a distanza' : ''
    frasi.push(`facciamo seguito all'incontro del ${dIt(r.data)}${dove}. In allegato trovate il rapporto con gli argomenti trattati e le indicazioni emerse.`)
    if (seg.sopralluogo) {
      frasi.push(seg.sopralluogo_data
        ? `Come concordato, proponiamo un sopralluogo congiunto in cantiere il ${dIt(seg.sopralluogo_data)}. Ci sentiremo nei giorni precedenti per confermarlo.`
        : 'Come concordato, proponiamo un sopralluogo congiunto in cantiere, da fissare insieme.')
    }
    if (seg.incontro) frasi.push('Come concordato, ci risentiremo per fissare un nuovo incontro.')
  }
  if (seg.formazione && !rett) frasi.push('Per la formazione mettiamo in copia l\'Ufficio corsi di FORMEDIL PADOVA, che Vi contatterà.')
  let elenco: string[] = []
  if (rett) {
    /* la rettifica: stessa forma di quella dei verbali, senza le frasi del primo invio */
    const cosa = r.tipo === 'quesito' ? 'la risposta al Vostro quesito' : 'il rapporto di consulenza'
    oggetto = oggetto.replace('FORMEDIL Padova -AREA SICUREZZA E SALUTE- ', 'FORMEDIL Padova -AREA SICUREZZA E SALUTE- RETTIFICA ')
    frasi.length = 0
    frasi.push(`Vi comunichiamo che ${cosa} ${num}${rett.dataPrima ? `, già trasmess${r.tipo === 'quesito' ? 'a' : 'o'} il ${dIt(rett.dataPrima)}` : ''}, è stat${r.tipo === 'quesito' ? 'a' : 'o'} rettificat${r.tipo === 'quesito' ? 'a' : 'o'}.`)
    elenco = (rett.modifiche || []).map((m) => String(m).slice(0, 200)).slice(0, 30)
    if (rett.nota) frasi.push('Nota: ' + String(rett.nota).slice(0, 1000))
    frasi.push(`In allegato trovate la versione corretta, che sostituisce integralmente quella inviata in precedenza, da ritenersi priva di validità.`)
  }
  frasi.push('Restiamo a disposizione per ogni chiarimento.')
  const firmatario = [tecnico?.titolo, tecnico?.tecnico_nome, tecnico?.tecnico_cognome].filter(Boolean).join(' ')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#333">
      <p>${esc(saluto)}</p>
      ${frasi.slice(0, 1).map((f) => `<p>${esc(f)}</p>`).join('')}
      ${elenco.length ? `<p>Modifiche:</p><ul>${elenco.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      ${frasi.slice(1).map((f) => `<p>${esc(f)}</p>`).join('\n      ')}
      <p>Cordiali saluti<br>${esc(firmatario)}<br>
      <span style="color:#e7500f;font-weight:bold">FORMEDIL PADOVA</span> — Area Sicurezza e Salute<br>
      Via Basilicata 10, 35127 Padova</p>
    </div>`
  return { oggetto, html, saluto, frasi, elenco }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const risposta = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
  try {
    const auth = req.headers.get('Authorization') || ''
    if (!auth.startsWith('Bearer ')) return risposta(401, { ok: false, error: 'accesso non autorizzato' })
    const SUPA = Deno.env.get('SUPABASE_URL')!
    const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
    const SRV = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const SA_JSON = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')
    if (!SA_JSON) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON non configurato')
    if (!SRV) throw new Error('Chiavi Supabase non disponibili nella funzione')

    /* letture CON L'ACCESSO DI CHI CHIAMA: se la policy non gli fa vedere il rapporto, non lo manda */
    const utente = createClient(SUPA, ANON, {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: u, error: eu } = await utente.auth.getUser()
    if (eu || !u?.user?.email) return risposta(401, { ok: false, error: 'accesso non autorizzato' })
    const { data: pers, error: ep } = await utente.rpc('is_personale')
    if (ep || pers !== true) return risposta(403, { ok: false, error: 'utente non abilitato' })

    const b = await req.json()
    const srv = createClient(SUPA, SRV, { auth: { persistSession: false, autoRefreshToken: false } })
    const sa = JSON.parse(SA_JSON)
    const chi = String(u.user.email).toLowerCase()

    /* ── FOTO E ALLEGATI ── */
    if (b?.azione === 'scarica') {
      /* la riga si legge con l'accesso di chi chiama: se non vede il rapporto, non vede il file */
      const { data: a, error: ea } = await utente.from('consulenze_rapporti_allegati').select('id,drive_id,mime,nome').eq('id', b.allegato_id).maybeSingle()
      if (ea) throw new Error('Non sono riuscito a leggere l\'allegato: ' + ea.message)
      if (!a) return risposta(403, { ok: false, error: 'allegato non trovato o non visibile' })
      const drive = await getToken(sa, 'https://www.googleapis.com/auth/drive')
      const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${a.drive_id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${drive}` } })
      if (!dl.ok) throw new Error(`File non letto da Drive (HTTP ${dl.status})`)
      return risposta(200, { ok: true, base64: b64DaBytes(new Uint8Array(await dl.arrayBuffer())), mime: a.mime, nome: a.nome })
    }
    if (b?.azione === 'carica' || b?.azione === 'elimina') {
      /* può caricare o togliere chi può modificare il rapporto: lo dice la policy, provando a scriverlo */
      const rid = b.azione === 'carica' ? Number(b.rapporto_id)
        : (await srv.from('consulenze_rapporti_allegati').select('rapporto_id').eq('id', b.allegato_id).maybeSingle()).data?.rapporto_id
      if (!rid) throw new Error('Rapporto o allegato non trovato')
      const { data: puo, error: ep2 } = await utente.from('consulenze_rapporti').update({ aggiornato_da: chi })
        .eq('id', rid).in('stato', ['bozza', 'riaperto']).select('id,impresa,data,esercizio,allegati_cartella_id').maybeSingle()
      if (ep2) throw new Error('Non sono riuscito a controllare il rapporto: ' + ep2.message)
      if (!puo) return risposta(403, { ok: false, error: 'il rapporto non si può modificare (è definitivo, o non è tuo)' })
      const drive = await getToken(sa, 'https://www.googleapis.com/auth/drive')

      if (b.azione === 'elimina') {
        const { data: a } = await srv.from('consulenze_rapporti_allegati').select('id,drive_id').eq('id', b.allegato_id).maybeSingle()
        if (!a) throw new Error('Allegato non trovato')
        const { error: ed } = await srv.from('consulenze_rapporti_allegati').delete().eq('id', a.id)
        if (ed) throw new Error('Allegato non tolto: ' + ed.message)
        /* nel cestino di Drive, non cancellato: per 30 giorni si recupera */
        const c = await fetch(`https://www.googleapis.com/drive/v3/files/${a.drive_id}?supportsAllDrives=true`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${drive}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) })
        return risposta(200, { ok: true, cestinato: c.ok })
      }

      const tipo = b.tipo === 'foto' ? 'foto' : 'documento'
      const nome = String(b.nome || '').trim()
      if (!nomeAllegatoValido(tipo, nome, b.mime)) throw new Error(tipo === 'foto' ? 'La foto deve essere JPEG o PNG' : 'Tipo di file non ammesso: PDF, Word, Excel, testo o immagini')
      const bytes = Uint8Array.from(atob(String(b.base64 || '')), (ch) => ch.charCodeAt(0))
      if (!bytes.length) throw new Error('File vuoto')
      if (bytes.length > MAX_FILE) throw new Error('File troppo grande: al massimo 8 MB')
      const { count, error: ec } = await srv.from('consulenze_rapporti_allegati').select('id', { count: 'exact', head: true }).eq('rapporto_id', rid).eq('tipo', tipo)
      if (ec) throw new Error('Non sono riuscito a contare gli allegati: ' + ec.message)
      if ((count || 0) >= (tipo === 'foto' ? MAX_FOTO : MAX_DOC)) throw new Error(tipo === 'foto' ? `Al massimo ${MAX_FOTO} foto` : `Al massimo ${MAX_DOC} documenti`)

      let cartella = puo.allegati_cartella_id as string | null
      if (!cartella) {
        const { data: cfgC } = await srv.from('s_config').select('valore').eq('chiave', 'consulenze_cartella').maybeSingle()
        const percorso = cfgC?.valore || '2_AREE/Servizi_CPT/richieste/Richiesta CONSULENZE/rapporti'
        const base = await risolviCartella(drive, percorso)
        if (!base) throw new Error('Cartella dei rapporti non trovata su Drive: ' + percorso)
        const es = await creaCartella(drive, base, cartellaEsercizio(puo.esercizio || esercizioDi(puo.data)))
        const alle = await creaCartella(drive, es, 'allegati')
        cartella = await creaCartella(drive, alle, nomeCartellaRapporto({ id: rid, impresa: puo.impresa }))
        await srv.from('consulenze_rapporti').update({ allegati_cartella_id: cartella }).eq('id', rid)
      }
      const nomeDrive = tipo === 'foto' ? `foto_${Date.now()}.${b.mime === 'image/png' ? 'png' : 'jpg'}` : nome
      const meta = JSON.stringify({ name: nomeDrive, parents: [cartella], appProperties: { consulenza_rapporto_id: String(rid) } })
      const corpo = '-----=b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta
        + `\r\n-----=b\r\nContent-Type: ${b.mime || 'application/octet-stream'}\r\nContent-Transfer-Encoding: base64\r\n\r\n`
        + String(b.base64) + '\r\n-----=b--'
      const up = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true', {
        method: 'POST', headers: { Authorization: `Bearer ${drive}`, 'Content-Type': 'multipart/related; boundary="---=b"' }, body: corpo })
      const ud = await up.json()
      if (!ud.id) throw new Error('Caricamento su Drive non riuscito: ' + JSON.stringify(ud).slice(0, 200))
      const { data: riga, error: ei } = await srv.from('consulenze_rapporti_allegati').insert({
        rapporto_id: rid, tipo, nome, mime: b.mime || null, dimensione: bytes.length, drive_id: ud.id,
        didascalia: b.didascalia ? String(b.didascalia).slice(0, 300) : null, alla_mail: tipo === 'documento',
        ordine: (count || 0), caricato_da: chi,
      }).select('*').maybeSingle()
      if (ei) {
        /* la riga non c'è: il file non resta orfano su Drive */
        await fetch(`https://www.googleapis.com/drive/v3/files/${ud.id}?supportsAllDrives=true`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${drive}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) })
        throw new Error('Allegato non registrato: ' + ei.message)
      }
      return risposta(200, { ok: true, allegato: riga })
    }

    /* ── INVIO (anche di una rettifica) ── */
    const { rapporto_id, pdf_base64, nome_file } = b || {}
    if (!rapporto_id) throw new Error('rapporto_id mancante')
    if (!pdf_base64) throw new Error('PDF mancante')
    if (!/^[\w.,()\- ]+\.pdf$/.test(String(nome_file || ''))) throw new Error('Nome del file non valido')

    const { data: r, error: er } = await utente.from('consulenze_rapporti').select('*').eq('id', rapporto_id).maybeSingle()
    if (er) throw new Error('Non sono riuscito a leggere il rapporto: ' + er.message)
    if (!r) return risposta(403, { ok: false, error: 'rapporto non trovato o non visibile' })
    if (r.stato !== 'definitivo' || !r.numero) throw new Error('Il rapporto non è ancora definitivo')

    const [{ data: persone, error: e1 }, { data: tec, error: e2 }, { data: inc, error: e3 }, { data: cfgR, error: e4 },
      { data: allegati, error: e5 }, { data: invii, error: e6 }] = await Promise.all([
      srv.from('consulenze_rapporti_persone').select('*').eq('rapporto_id', r.id).order('ordine'),
      srv.from('tecnici').select('tecnico_nome,tecnico_cognome,titolo,email').eq('tecnico_id', r.tecnico_id).maybeSingle(),
      srv.from('incarichi').select('id,impresa,data_richiesta').eq('id', r.incarico_id).maybeSingle(),
      srv.from('s_config').select('chiave,valore').in('chiave', ['consulenze_cc', 'consulenze_cartella', 'coordinatore_email', 'ufficio_corsi_email']),
      srv.from('consulenze_rapporti_allegati').select('*').eq('rapporto_id', r.id).order('ordine'),
      srv.from('consulenze_rapporti_invii').select('versione,inviato_il,inviato_a').eq('rapporto_id', r.id).order('versione'),
    ])
    const eLett = e1 || e2 || e3 || e4 || e5 || e6
    if (eLett) throw new Error('Lettura non riuscita: ' + eLett.message)
    const cfg = Object.fromEntries((cfgR || []).map((x: any) => [x.chiave, x.valore]))

    /* rettifica: dalla seconda versione; la ricevono anche quelli che avevano avuto la versione di prima */
    const rett = Number(r.versione || 1) > 1
    const prima = (invii || []).filter((x: any) => x.versione < Number(r.versione || 1))
    const ultimaPrima = prima[prima.length - 1] || null
    const dest = [...new Set([
      ...(persone || []).filter((p: any) => p.riceve && emailOk(p.email)).map((p: any) => p.email.trim().toLowerCase()),
      ...(rett ? prima.flatMap((x: any) => x.inviato_a || []).filter(emailOk).map((s: string) => s.trim().toLowerCase()) : []),
    ])]
    if (!dest.length) throw new Error('Nessun destinatario con l\'indirizzo e-mail')
    const cc = [...new Set([cfg.consulenze_cc, cfg.coordinatore_email, tec?.email,
      r.seguito?.formazione ? cfg.ufficio_corsi_email : null]
      .filter(emailOk).map((s: string) => s.trim().toLowerCase()))].filter((s) => !dest.includes(s))

    const [gmail, drive] = await Promise.all([
      getToken(sa, 'https://www.googleapis.com/auth/gmail.send'),
      getToken(sa, 'https://www.googleapis.com/auth/drive'),
    ])

    /* ── archivio nel vault: se non riesce la mail parte lo stesso, e lo si dice ── */
    let driveId: string | null = r.pdf_drive_id || null
    let driveUrl: string | null = r.pdf_drive_url || null
    const percorso = cfg.consulenze_cartella || '2_AREE/Servizi_CPT/richieste/Richiesta CONSULENZE/rapporti'
    let erroreArchivio: string | null = null
    if (!driveId) {
      try {
        const base = await risolviCartella(drive, percorso)
        if (!base) throw new Error('cartella non trovata: ' + percorso)
        const sub = await creaCartella(drive, base, cartellaEsercizio(r.esercizio))
        const meta = JSON.stringify({ name: nome_file, parents: [sub], appProperties: { consulenza_rapporto_id: String(r.id) } })
        const corpo = '-----=b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta
          + '\r\n-----=b\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n'
          + pdf_base64 + '\r\n-----=b--'
        const up = await fetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true', {
            method: 'POST',
            headers: { Authorization: `Bearer ${drive}`, 'Content-Type': 'multipart/related; boundary="---=b"' },
            body: corpo,
          })
        const ud = await up.json()
        if (!ud.id) throw new Error(JSON.stringify(ud).slice(0, 200))
        driveId = ud.id
        driveUrl = ud.webViewLink || `https://drive.google.com/file/d/${ud.id}/view`
      } catch (e) {
        erroreArchivio = (e instanceof Error && e.message) || 'archivio non riuscito'
        console.warn('archivio su Drive non riuscito:', erroreArchivio)
      }
    }

    /* ── i documenti spuntati «alla mail»: si leggono da Drive prima di spedire ── */
    const docs = (allegati || []).filter((a: any) => a.tipo === 'documento' && a.alla_mail)
    const pesoPdf = Math.floor(String(pdf_base64).length * 3 / 4)
    const peso = pesoPdf + docs.reduce((s: number, a: any) => s + (a.dimensione || 0), 0)
    if (peso > MAX_MAIL) throw new Error(`Allegati troppo pesanti per una mail (${Math.round(peso / 1048576)} MB su 18): togli la spunta «alla mail» a qualche documento`)
    const parti: string[] = []
    for (const a of docs) {
      const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${a.drive_id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${drive}` } })
      if (!dl.ok) throw new Error(`Allegato «${a.nome}» non letto da Drive (HTTP ${dl.status}): la mail non è partita`)
      const nomeA = String(a.nome).replace(/["\r\n]/g, '')
      parti.push(`--BOUNDARY`, `Content-Type: ${a.mime || 'application/octet-stream'}`,
        `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(nomeA)}`,
        'Content-Transfer-Encoding: base64', '', wrapBase64(b64DaBytes(new Uint8Array(await dl.arrayBuffer()))), '')
    }

    /* ── la mail ── */
    const modifiche: string[] = Array.isArray(b.modifiche) ? b.modifiche.map((m: unknown) => String(m).slice(0, 200)).slice(0, 30) : []
    const { oggetto, html } = testoMail(r, persone || [], tec || {}, inc || {},
      rett ? { dataPrima: ultimaPrima?.inviato_il || null, modifiche, nota: r.nota_rettifica } : null)
    const boundary = `----=_B_${Date.now()}`
    const mime = [
      'MIME-Version: 1.0',
      'From: FORMEDIL PADOVA <cptpd@did.formedilpadova.it>',
      `To: ${dest.join(', ')}`,
      cc.length ? `Cc: ${cc.join(', ')}` : '',
      emailOk(tec?.email) ? `Reply-To: ${tec!.email}` : '',
      `Subject: =?UTF-8?B?${utf8ToBase64(oggetto)}?=`,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(utf8ToBase64(html)),
      '',
      `--${boundary}`,
      'Content-Type: application/pdf',
      `Content-Disposition: attachment; filename="${nome_file}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(String(pdf_base64).replace(/\s/g, '')),
      '',
      ...parti.map((x) => x.replace('--BOUNDARY', `--${boundary}`)),
      `--${boundary}--`,
    ].filter((x) => x !== '').join('\r\n')

    const inviata = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${gmail}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: toBase64Url(utf8ToBase64(mime)) }),
    })
    const esitoMail = await inviata.json()
    if (!inviata.ok) throw new Error('Invio non riuscito: ' + JSON.stringify(esitoMail).slice(0, 300))

    /* i campi dell'invio li scrive la funzione (il rapporto definitivo è chiuso per tutti gli altri) */
    const ora = new Date().toISOString()
    const { error: eAgg } = await srv.from('consulenze_rapporti').update({
      nome_file, pdf_drive_id: driveId, pdf_drive_url: driveUrl,
      inviato_il: ora, inviato_a: dest, inviato_cc: cc,
    }).eq('id', r.id)
    if (eAgg) console.warn('rapporto non aggiornato dopo l\'invio:', eAgg.message)
    const dati = b.dati && typeof b.dati === 'object' && JSON.stringify(b.dati).length < 200000 ? b.dati : null
    const { error: eInv } = await srv.from('consulenze_rapporti_invii').insert({
      rapporto_id: r.id, versione: Number(r.versione || 1), tipo: rett ? 'rettifica' : 'invio', inviato_il: ora, inviato_da: chi,
      inviato_a: dest, inviato_cc: cc, nome_file, pdf_drive_id: driveId, pdf_drive_url: driveUrl,
      modifiche: rett ? modifiche : null, nota: rett ? (r.nota_rettifica || null) : null, dati,
    })
    if (eInv) console.warn('invio non registrato:', eInv.message)
    /* la cartella di foto e allegati prende il nome del rapporto, ora che ha il numero (l'id su Drive non cambia) */
    if (r.allegati_cartella_id && !rett) {
      const stem = String(nome_file).replace(/(_rev\d+)?\.pdf$/i, '') + '_allegati'
      await fetch(`https://www.googleapis.com/drive/v3/files/${r.allegati_cartella_id}?supportsAllDrives=true`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${drive}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: stem }) })
        .catch(() => null)
    }
    if (r.consulenza_id) {
      const { error: eCons } = await srv.from('s_consulenze').update({ trasmessa_il: ora, updated_at: ora }).eq('id', r.consulenza_id)
      if (eCons) console.warn('pratica non aggiornata dopo l\'invio:', eCons.message)
    }

    return risposta(200, {
      ok: true, numero: `${r.numero}/${r.esercizio}`, destinatari: dest, cc, rettifica: rett, versione: Number(r.versione || 1),
      registrato: !eInv, allegati_mail: docs.length,
      archiviato: !!driveId, drive_url: driveUrl, cartella: `${percorso}/${cartellaEsercizio(r.esercizio)}`,
      errore_archivio: erroreArchivio, aggiornato: !eAgg,
    })
  } catch (e) {
    return risposta(400, { ok: false, error: (e instanceof Error && e.message) || 'errore interno' })
  }
})
