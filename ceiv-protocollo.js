/* ============================================================
   Le liste per la Cassa Edile passano dal protocollo (03/12/2026,
   decisione 8 del controllo di coerenza, approvata dall'utente).

   Prima «Invia a CEIV» e «Invia imprese a CEIV» spedivano subito da
   Gmail (funzione send-ceiv): niente numero di protocollo, oggetto
   senza il prefisso dell'ufficio, corpo e firma propri. Ora fanno quel
   che fa ogni mail verso fuori:
   1. prendono il numero in USCITA intestato alla Cassa (s_crea_protocollo);
   2. depositano Excel e PDF in 2_AREE/Enti/CEIV/Liste inviate alla Cassa/,
      col numero di protocollo nel nome (allegati-protocollo lo mette in coda),
      e li collegano al protocollo (s_prot_allegati);
   3. chiedono la bozza alla funzione di «Invia protocollato» (send-protocollo):
      cartiglio col QR, firma dell'ufficio, oggetto nella forma di sempre;
   4. registrano la preparazione (s_prot_invii) e scrivono nelle note il
      testo completo della mail;
   5. scaricano il .eml: la mail la manda una persona, da Outlook.
   Lo può fare solo la segreteria: è la regola di s_crea_protocollo e di
   send-protocollo, qui solo ripetuta prima di cominciare.

   La parte senza browser (nomi, testi, note) è esportata per le prove.
   ============================================================ */
(function (root) {
  'use strict';

  const CASSA = { impresa_id: '80006710281', impresa_nome: 'CASSA EDILE di MUTUALITA’ e ASSISTENZA INTERPROVINCIALE del VENETO – C.E.I.V.' };
  const CARTELLA_CEIV = '2_AREE/Enti/CEIV';
  const SOTTOCARTELLA = 'Liste inviate alla Cassa';
  const TIPO_DOC = { id: 17, txt: 'Informazioni' };
  const MITTENTE_NOTE = 'Formedil Padova - Area Sicurezza e Salute <cpt@formedilpadova.it>';

  /* i due invii: che cosa c'è nei file e come si chiamano nel vault */
  const TIPI = {
    visite: {
      oggetto: 'Lista delle visite nei cantieri con codice CNCE',
      descrizione: 'lista-visite-cantieri-CNCE',
      corpo: (periodo, n) => `in allegato trasmettiamo l'estrazione delle visite effettuate nei cantieri con codice CNCE per il periodo ${periodo}${n ? ` (${n} visite)` : ''}.\n\nSono allegati due file: il riepilogo in Excel e la lista in PDF raggruppata per codice cantiere.`,
    },
    imprese: {
      oggetto: 'Imprese e lavoratori presenti nei cantieri con codice CNCE',
      descrizione: 'imprese-per-cantiere-visitato',
      corpo: (periodo, n) => `in allegato trasmettiamo, per le visite nei cantieri con codice CNCE del periodo ${periodo}${n ? ` (${n} righe)` : ''}, le imprese e i lavoratori autonomi trovati in cantiere, con partita IVA o codice fiscale e i lavoratori di ciascuno.\n\nSono allegati due file: il prospetto in Excel e lo stesso elenco in PDF.`,
    },
  };

  const SALUTO = 'Gentili,';

  /* aaaa_mm_gg_ELEN_Formedil-Padova_<descrizione>_<dal>_<al>.<ext>; il numero di
     protocollo lo accoda allegati-protocollo («_Prot_26-27_NNNN») */
  function nomeFile(tipo, dal, al, ext, oggiIso) {
    const t = TIPI[tipo];
    if (!t) throw new Error('tipo di lista sconosciuto: ' + tipo);
    const d = String(oggiIso).slice(0, 10).replace(/-/g, '_');
    const da = !dal || dal === '1900-01-01' ? 'inizio' : dal;
    return `${d}_ELEN_Formedil-Padova_${t.descrizione}_${da}_${al}.${ext}`;
  }

  function messaggio(tipo, periodo, n) {
    return TIPI[tipo].corpo(periodo, n) + '\n\nDistinti saluti.';
  }

  /* le note del protocollo, nella forma di «Invia protocollato» (mailDaNote la rilegge) */
  function noteDaMail({ to, cc = [], oggetto = '', allegati = [], saluto = '', messaggio = '' }) {
    const lista = (x) => (Array.isArray(x) ? x : String(x || '').split(/[,;]/)).map((s) => String(s).trim()).filter(Boolean);
    const copia = lista(cc);
    const nomi = lista(allegati);
    return [
      `Da: ${MITTENTE_NOTE}`,
      `A: ${lista(to).join(', ')}`,
      ...(copia.length ? [`Cc: ${copia.join(', ')}`] : []),
      `Oggetto: ${String(oggetto).replace(/[\r\n]+/g, ' ').trim()}`,
      `Allegati: ${nomi.length ? nomi.join('; ') : 'nessuno'}`,
      '',
      ...(String(saluto).trim() ? [String(saluto).trim(), ''] : []),
      String(messaggio).trim(),
    ].join('\n');
  }

  function codice(p) {
    if (!p) return '';
    if (p.esercizio) return `Prot_${p.esercizio}_${String(p.numero ?? '').padStart(4, '0')}`;
    return String(p.numero ?? '');
  }

  /* il messaggio d'errore delle funzioni sta nel corpo della risposta */
  async function motivo(data, error) {
    if (data && data.error) return data.error;
    try { const j = await error?.context?.json?.(); if (j && j.error) return j.error; } catch (_) { /* non JSON */ }
    return (error && error.message) || 'risposta vuota';
  }

  function b64Byte(b64) {
    const bin = atob(b64);
    const byte = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) byte[i] = bin.charCodeAt(i);
    return byte;
  }

  function scaricaEml(byte, nome) {
    const url = URL.createObjectURL(new Blob([byte], { type: 'message/rfc822' }));
    const a = document.createElement('a');
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* L'invio vero. `allegati` = [{ ext, b64, mime }] nell'ordine (il primo è il principale).
     `stato(msg)` scrive a che punto è. Torna { protocollo, codice, avvisi }. */
  async function prepara({ sb, tipo, to, cc = [], dal, al, periodo, n, allegati, oggiIso, email, stato = () => {} }) {
    const t = TIPI[tipo];
    if (!t) throw new Error('tipo di lista sconosciuto: ' + tipo);
    const a = [].concat(to || []).map((x) => String(x).trim()).filter(Boolean);
    const copia = [].concat(cc || []).map((x) => String(x).trim()).filter(Boolean);
    if (!a.length) throw new Error('Manca l’indirizzo della Cassa.');
    const msg = messaggio(tipo, periodo, n);
    const nomiBase = allegati.map((x) => nomeFile(tipo, dal, al, x.ext, oggiIso));

    stato('⏳ Protocollo in uscita…');
    const { data: prot, error: eProt } = await sb.rpc('s_crea_protocollo', { p: {
      direzione: 'OUT', data_prot: oggiIso, data_doc: oggiIso, ...CASSA,
      oggetto: `${t.oggetto} – ${periodo}`,
      note: noteDaMail({ to: a, cc: copia, oggetto: t.oggetto, allegati: nomiBase, saluto: SALUTO, messaggio: msg }),
      sintesi: `${t.oggetto}, periodo ${periodo}${n ? `, ${n} righe` : ''}. Preparata dal gestionale visite (Zona Segreteria, estrazioni per la Cassa).`,
      ufficio: 'Segreteria Area Sicurezza e Salute', mezzo: 'e-mail', tipo_doc_id: TIPO_DOC.id, tipo_doc_txt: TIPO_DOC.txt,
    } });
    if (eProt || !prot) throw new Error('Protocollazione non riuscita: ' + ((eProt && eProt.message) || 'nessuna risposta') + '. Non è partito niente.');
    const cod = codice(prot);
    const dopo = (m) => new Error(`Protocollo ${cod} preso, ma ${m}. I dati sono a posto: completa dall’app segreteria, scheda del protocollo («＋ Carica» e «📤 Invia protocollato»).`);

    stato('⏳ Deposito dei file nella cartella della Cassa…');
    const { data: cart, error: eCart } = await sb.functions.invoke('allegati-protocollo', { body: { action: 'cartella', percorso: CARTELLA_CEIV } });
    if (eCart || !cart || !cart.id || cart.mancante) throw dopo('la cartella ' + CARTELLA_CEIV + ' non si trova su Drive (' + (cart?.mancante || await motivo(cart, eCart)) + ')');
    const { data: sotto, error: eSotto } = await sb.functions.invoke('allegati-protocollo', { body: { action: 'crea_cartella', parent_id: cart.id, nome: SOTTOCARTELLA } });
    if (eSotto || !sotto || !sotto.id) throw dopo('la cartella «' + SOTTOCARTELLA + '» non si è creata (' + await motivo(sotto, eSotto) + ')');

    const caricati = [];
    for (let i = 0; i < allegati.length; i++) {
      const x = allegati[i];
      const { data: su, error: eUp } = await sb.functions.invoke('allegati-protocollo', { body: {
        action: 'upload', codice: cod, filename: nomiBase[i], mime_type: x.mime, base64: x.b64, parent_id: sotto.id,
      } });
      if (eUp || !su || !su.drive_file_id) throw dopo(`il file ${nomiBase[i]} non è stato depositato (${await motivo(su, eUp)})`);
      const nome = su.file_name || nomiBase[i];
      const { error: eAll } = await sb.from('s_prot_allegati').insert({
        protocollo_id: prot.id, nome, mime: x.mime, dimensione: su.dimensione ?? null, principale: i === 0, created_by: email || null,
        drive_file_id: su.drive_file_id, drive_url: su.drive_url || `https://drive.google.com/file/d/${su.drive_file_id}/view`,
      });
      if (eAll) throw dopo(`il file ${nome} è su Drive ma non è collegato al protocollo (${eAll.message})`);
      caricati.push({ id: su.drive_file_id, nome });
    }

    stato('⏳ Bozza della mail…');
    const { data: bz, error: eBz } = await sb.functions.invoke('send-protocollo', { body: {
      protocolloId: prot.id, modo: 'protocollato', azione: 'bozza',
      to: a, cc: copia, saluto: SALUTO, messaggio: msg, oggettoMail: t.oggetto,
      driveFileIds: caricati.map((f) => f.id),
    } });
    if (eBz || !bz || bz.error || !bz.eml) throw dopo('la bozza non si è preparata (' + await motivo(bz, eBz) + ')');

    const avvisi = [];
    const nomi = (bz.allegati && bz.allegati.length) ? bz.allegati : caricati.map((f) => f.nome);
    const { error: eInv } = await sb.from('s_prot_invii').insert({
      protocollo_id: prot.id, modo: 'protocollato', canale: 'outlook', destinatari: a, cc: copia, gruppi: [],
      oggetto: bz.oggetto || null, testo: msg, saluto: SALUTO, allegati: nomi, preparata_da: email || null,
    });
    if (eInv) avvisi.push('preparazione non registrata nel protocollo: ' + eInv.message);
    const { error: eNote } = await sb.from('s_protocollo').update({
      note: noteDaMail({ to: a, cc: copia, oggetto: bz.oggetto || t.oggetto, allegati: nomi, saluto: SALUTO, messaggio: msg }),
      mail_destinatari: [a.join(', '), copia.length ? 'cc ' + copia.join(', ') : ''].filter(Boolean).join('; '),
    }).eq('id', prot.id);
    if (eNote) avvisi.push('testo della mail non scritto nelle note del protocollo: ' + eNote.message);

    scaricaEml(b64Byte(bz.eml), bz.nomeFile || `${t.descrizione}_${cod}.eml`);
    return { protocollo: prot, codice: cod, avvisi };
  }

  const api = { prepara, nomeFile, messaggio, noteDaMail, codice, CASSA, TIPI, SALUTO, CARTELLA_CEIV, SOTTOCARTELLA, TIPO_DOC };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CeivProtocollo = api;
})(typeof window !== 'undefined' ? window : globalThis);
