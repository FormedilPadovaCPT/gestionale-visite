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

/* Le frasi della mail: un incontro o una risposta, non una visita (disegno del 19/12/2026) */
export function testoMail(r: Record<string, any>, persone: Record<string, any>[], tecnico: Record<string, any>, inc: Record<string, any>) {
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
  if (seg.formazione) frasi.push('Per la formazione mettiamo in copia l\'Ufficio corsi di FORMEDIL PADOVA, che Vi contatterà.')
  frasi.push('Restiamo a disposizione per ogni chiarimento.')
  const firmatario = [tecnico?.titolo, tecnico?.tecnico_nome, tecnico?.tecnico_cognome].filter(Boolean).join(' ')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#333">
      <p>${esc(saluto)}</p>
      ${frasi.map((f) => `<p>${esc(f)}</p>`).join('\n      ')}
      <p>Cordiali saluti<br>${esc(firmatario)}<br>
      <span style="color:#e7500f;font-weight:bold">FORMEDIL PADOVA</span> — Area Sicurezza e Salute<br>
      Via Basilicata 10, 35127 Padova</p>
    </div>`
  return { oggetto, html, saluto, frasi }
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
    const { rapporto_id, pdf_base64, nome_file } = b || {}
    if (!rapporto_id) throw new Error('rapporto_id mancante')
    if (!pdf_base64) throw new Error('PDF mancante')
    if (!/^[\w.,()\- ]+\.pdf$/.test(String(nome_file || ''))) throw new Error('Nome del file non valido')

    const { data: r, error: er } = await utente.from('consulenze_rapporti').select('*').eq('id', rapporto_id).maybeSingle()
    if (er) throw new Error('Non sono riuscito a leggere il rapporto: ' + er.message)
    if (!r) return risposta(403, { ok: false, error: 'rapporto non trovato o non visibile' })
    if (r.stato !== 'definitivo' || !r.numero) throw new Error('Il rapporto non è ancora definitivo')

    const srv = createClient(SUPA, SRV, { auth: { persistSession: false, autoRefreshToken: false } })
    const [{ data: persone, error: e1 }, { data: tec, error: e2 }, { data: inc, error: e3 }, { data: cfgR, error: e4 }] = await Promise.all([
      srv.from('consulenze_rapporti_persone').select('*').eq('rapporto_id', r.id).order('ordine'),
      srv.from('tecnici').select('tecnico_nome,tecnico_cognome,titolo,email').eq('tecnico_id', r.tecnico_id).maybeSingle(),
      srv.from('incarichi').select('id,impresa,data_richiesta').eq('id', r.incarico_id).maybeSingle(),
      srv.from('s_config').select('chiave,valore').in('chiave', ['consulenze_cc', 'consulenze_cartella', 'coordinatore_email', 'ufficio_corsi_email']),
    ])
    const eLett = e1 || e2 || e3 || e4
    if (eLett) throw new Error('Lettura non riuscita: ' + eLett.message)
    const cfg = Object.fromEntries((cfgR || []).map((x: any) => [x.chiave, x.valore]))

    const dest = [...new Set((persone || []).filter((p: any) => p.riceve && emailOk(p.email)).map((p: any) => p.email.trim().toLowerCase()))]
    if (!dest.length) throw new Error('Nessun destinatario con l\'indirizzo e-mail')
    const cc = [...new Set([cfg.consulenze_cc, cfg.coordinatore_email, tec?.email,
      r.seguito?.formazione ? cfg.ufficio_corsi_email : null]
      .filter(emailOk).map((s: string) => s.trim().toLowerCase()))].filter((s) => !dest.includes(s))

    const sa = JSON.parse(SA_JSON)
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

    /* ── la mail ── */
    const { oggetto, html } = testoMail(r, persone || [], tec || {}, inc || {})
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
    if (r.consulenza_id) {
      const { error: eCons } = await srv.from('s_consulenze').update({ trasmessa_il: ora, updated_at: ora }).eq('id', r.consulenza_id)
      if (eCons) console.warn('pratica non aggiornata dopo l\'invio:', eCons.message)
    }

    return risposta(200, {
      ok: true, numero: `${r.numero}/${r.esercizio}`, destinatari: dest, cc,
      archiviato: !!driveId, drive_url: driveUrl, cartella: `${percorso}/${cartellaEsercizio(r.esercizio)}`,
      errore_archivio: erroreArchivio, aggiornato: !eAgg,
    })
  } catch (e) {
    return risposta(400, { ok: false, error: (e instanceof Error && e.message) || 'errore interno' })
  }
})
