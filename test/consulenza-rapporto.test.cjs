// node test/consulenza-rapporto.test.cjs
// (19/12/2026, chiesto dall'utente) Le consulenze e i quesiti affidati ai tecnici si fanno dal gestionale con una
// maschera loro: rapporto numerato per esercizio («Consulenza n. N/AA-AA», niente protocollo in uscita), PDF con la
// firma del tecnico, mail ai presenti spuntati «riceve» con l'ufficio in copia. Qui si controlla che le regole restino.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const dir = path.join(__dirname, '..');
const leggi = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
const html = leggi('index.html');
const js = leggi('consulenza-rapporto.js');
const stat = leggi('statistiche-consulenze.js');
const veste = leggi('veste-v2.js');
const yml = leggi('.github/workflows/deploy-pages.yml');
const sql = leggi('supabase/sql/2026_12_19_consulenze_rapporti.sql');
const fn = leggi('supabase/functions/send-rapporto-consulenza/index.ts');
const toml = leggi('supabase/config.toml');

/* ── il modulo: quali incarichi, di chi, il nome del file ── */
const ctx = { document: { getElementById: () => null, addEventListener: () => {} }, S: { user: { email: 'Tecnico@Esempio.it' } } };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(js, ctx);
const C = ctx.ConsRapp;
assert.ok(C && typeof C.apri === 'function' && typeof C.pulsante === 'function');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Consulenza in sede Impresa' }), 'incontro');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Consulenza in Cantiere' }), 'incontro');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Consulenza in sede CPT' }), 'incontro');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Quesito tecnico' }), 'quesito');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Consulenza Telefonica' }), 'quesito');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Informazioni' }), 'quesito');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Informazioni Rapporto di sopralluogo in cantiere' }), null, 'non è un quesito');
assert.strictEqual(C.tipo({ tipo_richiesta: 'Sopralluogo in Cantiere - Visita singola' }), null);
assert.strictEqual(C.tipo({ tipo_richiesta: 'Consulenza in Cantiere; Serie di visite' }), null, 'più richieste insieme: non si indovina');
assert.ok(C.mio({ tecnico_email: 'tecnico@esempio.it' }), 'il tecnico si riconosce a maiuscole ignorate');
assert.ok(!C.mio({ tecnico_email: 'altro@esempio.it' }));
assert.ok(/Fai la consulenza/.test(C.pulsante({ id: 1, stato: 'aperto', tipo_richiesta: 'Consulenza in Cantiere', tecnico_email: 'tecnico@esempio.it' })));
assert.ok(/Rispondi al quesito/.test(C.pulsante({ id: 1, stato: 'aperto', tipo_richiesta: 'Quesito tecnico', tecnico_email: 'tecnico@esempio.it' })));
assert.strictEqual(C.pulsante({ id: 1, stato: 'aperto', tipo_richiesta: 'Quesito tecnico', tecnico_email: 'altro@esempio.it' }), '', 'il pulsante è solo di chi ha l\'incarico');
assert.ok(/📄 rapporto/.test(C.pulsante({ id: 1, stato: 'eseguito', tipo_richiesta: 'Quesito tecnico' })), 'a incarico eseguito resta il rapporto');
assert.strictEqual(C.nomeFile({ tipo: 'incontro', impresa: 'VITTADELLO S.p.A.', data: '2026-12-18', numero: 1, esercizio: '26-27' }),
  '2026_12_18_REL_VITTADELLO_rapporto-consulenza_n1-26-27.pdf', 'sigla REL, niente forma giuridica, numero _nN-AA-AA');
assert.strictEqual(C.nomeFile({ tipo: 'quesito', impresa: 'Edil Più srl', data: '2026-12-18', numero: 12, esercizio: '26-27' }),
  '2026_12_18_REL_Edil-Piu_risposta-quesito_n12-26-27.pdf');
assert.ok(/_bozza/.test(C.nomeFile({ tipo: 'quesito', impresa: 'X', data: '2026-12-18' })), 'l\'anteprima non porta un numero che non c\'è');

/* il tecnico non sceglie il numero né chiude l'incarico da sé: lo fa il database */
assert.ok(/sb\.rpc\('consulenza_definitivo', \{ p_id: rap\.id \}\)/.test(js));
assert.ok(!/from\('incarichi'\)\.update/.test(js), 'l\'incarico non si scrive dal browser');
assert.ok(/functions\/v1\/send-rapporto-consulenza/.test(js) && /rapporto_id: rap\.id/.test(js), 'manda il server, col solo id');
assert.ok(/una lettura fallita non è un «non c'è»/.test(js), 'aprire non crea un secondo rapporto se la lettura fallisce');
assert.ok(/Una norma non si cita a memoria/.test(js) && /spunta «vigente»/.test(js), 'le norme citate si controllano');
assert.ok(/getFirmaSignedUrl/.test(js) && /window\.getFirmaSignedUrl=getFirmaSignedUrl; window\.fetchImageBase64=fetchImageBase64/.test(html), 'la firma del tecnico sul PDF');
assert.ok(/Le scelte e gli adempimenti restano in capo ai soggetti che la norma obbliga/.test(js));
assert.ok(!/Scuola Edile|CPT Padova/.test(js + fn), 'l\'ente si chiama FORMEDIL PADOVA');

/* ── la pagina Incarichi ── */
assert.ok(/if\(window\.ConsRapp&&ConsRapp\.tipo\(r\)\) head\+=' '\+ConsRapp\.pulsante\(r\)/.test(html), 'il pulsante nella scheda');
assert.ok(/\(window\.ConsRapp&&ConsRapp\.tipo\(r\)\)\?'':'<button class="btn-primary btn-sm" onclick="incNuovaVisita/.test(html), 'una consulenza non ha «Nuova visita»');
assert.ok(/<script src="consulenza-rapporto\.js\?v=\d+"><\/script>/.test(html));
assert.ok(/<script src="statistiche-consulenze\.js\?v=\d+"><\/script>/.test(html));
for (const f of ['consulenza-rapporto.js', 'statistiche-consulenze.js']) {
  assert.strictEqual((yml.match(new RegExp(f.replace('.', '\\.'), 'g')) || []).length, 2, f + ': pubblicato, in tutte e due le liste del deploy');
}

/* ── le statistiche ── */
assert.ok(/\['consulenze', '💬 Consulenze', \['Consulenze'\]\]/.test(veste) && /consulenze: \(\) => window\.statConsulenze/.test(veste));
assert.ok(/sb\.rpc\('dash_consulenze'/.test(stat) && /Non sono riuscito a leggere le statistiche delle consulenze/.test(stat), 'un errore non diventa zero');
const sctx = { document: { getElementById: () => null } }; sctx.window = sctx; vm.createContext(sctx); vm.runInContext(stat, sctx);
/* (22/12/2026, chiesto dall'utente) la pagina conta tutte le richieste, non solo le 31 col rapporto */
const SC = sctx.statConsulenze, es2627 = SC.periodo('2026/2027');
const anni = [{ es: 2019, n: 87, covid: 62, scritta: 29 }, { es: 2022, n: 17, covid: 1, scritta: 11 }];
const vuota = SC.costruisci({ totale: 0, andamento: anni }, es2627);
assert.ok(/non è registrata nessuna richiesta/.test(vuota) && /2019\/20/.test(vuota), "un esercizio vuoto lo dice, e l'andamento resta");
const piena = SC.costruisci({ totale: 40, covid: 10, imprese: 20, con_impresa: 30, ceiv: 15, dal: '2013-06-27', andamento: anni,
  per_esito: { scritta: 20, telefono: 6, incontro: 4, non_documentato: 10 }, per_chi: { tecnici: 25, segreteria: 15 },
  per_tipo: { informazioni: 40 }, per_argomento: [{ codice: 'dvr', descrizione: 'DVR <b>', n: 3 }], rapporti: { n: 0 } }, SC.periodo(''));
assert.ok(/<b>30<\/b> hanno una risposta agli atti \(75%\)/.test(piena), 'risposte = scritte, telefono e incontri');
assert.ok(/<b>15<\/b> su 30 \(50%\)/.test(piena) && /10 richieste non hanno un'impresa in anagrafica/.test(piena), "la quota C.E.I.V. è sulle sole richieste con l'impresa");
assert.ok(/DVR &lt;b&gt;/.test(piena), 'testi protetti');
assert.ok(/«Esito non scritto» non vuol dire che non si sia risposto/.test(piena), 'il dato che manca non diventa «non risposto»');
assert.deepStrictEqual(Array.from(SC.esercizi(anni), (r) => r.es + ':' + r.n), ['2019:87', '2020:0', '2021:0', '2022:17'], 'un esercizio senza richieste non sparisce dal grafico');
const riga0 = piena.split('<tr>').find((r) => />Consulenza nella nostra sede</.test(r));
assert.ok(riga0 && !/<i /.test(riga0), 'lo zero non ha una barra');
const una = SC.costruisci({ totale: 1, imprese: 1, con_impresa: 1, ceiv: 1, andamento: [], per_esito: { incontro: 1 }, rapporti: { n: 1, incontri: 1, minuti: 270 } }, es2627);
assert.ok(/<b>1<\/b> richiesta da <b>1<\/b> impresa/.test(una) && /<b>4,5<\/b> ore/.test(una) && !/1 richieste|1 imprese|\(100%\)|cons-p">\d/.test(una), 'il singolare, e niente percentuali su numeri piccoli');
assert.ok(!/tecnico_id|per_tecnico|tecnico_nome/.test(stat), 'nessun numero per singolo tecnico');
assert.ok(/classList\.add\('cons-aperta'\)/.test(stat) && /classList\.remove\('cons-aperta'\)/.test(stat), 'i filtri che qui non valgono si nascondono, e poi tornano');
const sqlTutte = leggi('supabase/sql/2026_12_22c_dash_consulenze_tutte_le_richieste.sql');
assert.ok(/not \(public\.is_personale\(\) or public\.is_viewer\(\)\) then return null/.test(sqlTutte) && /revoke all on function public\.dash_consulenze\(date, date\) from public, anon/.test(sqlTutte), 'solo personale e Consiglio');
assert.ok(/from public\.s_consulenze c where c\.incarico_id is null/.test(sqlTutte), 'la pratica con incarico si conta una volta sola');
assert.ok(/stato in \('Attiva', 'Sospesa'\)/.test(sqlTutte) && !/'per_tecnico'/.test(sqlTutte));
{ const visti = new Set(), blocco = sqlTutte.slice(sqlTutte.indexOf('(incarico_id, esito)'), sqlTutte.indexOf('v(esito, numeri)'));
  const n = blocco.match(/\b\d+\b/g); n.forEach((x) => { assert.ok(!visti.has(x), 'letto due volte: ' + x); visti.add(x); });
  assert.strictEqual(visti.size, 321, 'una lettura per ogni richiesta storica senza rapporto'); }

/* ── lo storico: senza numero, in sola lettura, niente PDF nuovo ── */
const sqlSto = leggi('supabase/sql/2026_12_19_consulenze_storico.sql');
assert.ok(/check \(stato <> 'storico' or numero is null\)/.test(sqlSto), 'lo storico non prende un numero');
assert.ok(/if old\.stato = 'storico' then\s+raise exception/.test(sqlSto), "lo storico non si modifica dall'app");
assert.ok(/cr\.stato in \('definitivo', 'storico'\)/.test(sqlSto), 'le statistiche contano lo storico');
assert.ok(/const sola = def \|\| storico;/.test(js) && /el\.disabled = sola;/.test(js) && /\$\('cr-invia'\)\.hidden = sola;/.test(js), 'maschera in sola lettura');
assert.ok(/\$\('cr-pdf'\)\.hidden = storico;/.test(js), 'nessun PDF nuovo per lo storico');
assert.ok(/\.in\('stato', \['riaperto', 'storico'\]\)/.test(js) && /return storici\.get\(r\?\.id\) \|\| null;/.test(js), 'lo storico con tipo Access vuoto o doppio si riconosce dal rapporto');
assert.ok(/\.eq\('tecnico_id', rR\.data\.tecnico_id\)/.test(js), "senza e-mail del tecnico vale il tecnico del rapporto");
assert.strictEqual(C.tipo({ id: 1, tipo_richiesta: 'Consulenza Telefonica; Informazioni' }), null, 'un tipo doppio senza rapporto storico non è una consulenza');

/* ── il database ── */
assert.ok(/constraint consulenze_rapporti_numero_unico unique \(esercizio, numero\)/.test(sql), 'un numero per esercizio');
assert.ok(/pg_advisory_xact_lock\(hashtext\('consulenze_rapporti_numero_' \|\| v_es\)\)/.test(sql), 'due definitivi insieme non prendono lo stesso numero');
assert.ok(/least\(ore_eff, coalesce\(i\.ore, ore_eff\)\)/.test(sql), 'si pagano le ore effettive fino alle autorizzate');
assert.ok(/raise exception 'Il rapporto di consulenza n\. %\/% è definitivo: non si modifica'/.test(sql), 'il definitivo non si tocca');
assert.ok(/SENZA security definer/.test(sql) && /create or replace function public\.tg_consulenze_rapporti_guard\(\)\nreturns trigger language plpgsql set search_path/.test(sql), 'la guardia guarda chi scrive davvero');
assert.ok(/new\.ore\s+:= old\.ore;/.test(sql) && /new\.corrispettivo\s+:= old\.corrispettivo;/.test(sql), 'il tecnico non si cambia ore e tariffa');
assert.ok(/mancano := array_append\(mancano, 'la tua firma scansionata/.test(sql), 'senza firma non diventa definitivo');
assert.ok(/ — da decidere in segreteria'/.test(sql), 'il sopralluogo proposto lo decide la segreteria');
assert.ok(/create or replace function public\.consulenza_dati_richiesta/.test(sql) && /lower\(coalesce\(i\.tecnico_email, ''\)\) = chi/.test(sql), 'i dati della pratica solo al tecnico dell\'incarico');
assert.ok(/create or replace function public\.dash_consulenze/.test(sql) && /stato in \('Attiva', 'Sospesa'\)/.test(sql), 'C.E.I.V. = attiva o sospesa nella lista della Cassa');

/* ── la funzione che spedisce ── */
assert.ok(/\[functions\.send-rapporto-consulenza\]\nverify_jwt = true/.test(toml), 'solo con un accesso valido');
assert.ok(/FORMEDIL Padova -AREA SICUREZZA E SALUTE- /.test(fn), 'il prefisso dell\'oggetto');
assert.ok(/utente\.from\('consulenze_rapporti'\)/.test(fn), 'il rapporto si legge con l\'accesso di chi chiama');
assert.ok(/r\.stato !== 'definitivo'/.test(fn), 'solo un rapporto definitivo');
assert.ok(/p\.riceve && emailOk\(p\.email\)/.test(fn) && !/b\.dest|body\.to/.test(fn), 'i destinatari dal database, non dal browser');
assert.ok(/cfg\.ufficio_corsi_email/.test(fn) && /cfg\.coordinatore_email/.test(fn) && /cfg\.consulenze_cc/.test(fn), 'le copie');
assert.ok(/Reply-To/.test(fn), 'si risponde al tecnico');
assert.ok(!/s_crea_protocollo/.test(fn + js), 'niente protocollo in uscita');

/* ── riapertura e rettifica (19/12/2026) ── */
const sql2 = leggi('supabase/sql/2026_12_19_consulenze_rettifica_allegati.sql');
assert.ok(/if not public\.is_segreteria\(\) then raise exception 'Un rapporto definitivo lo riapre solo la segreteria'/.test(sql2), 'riapre solo la segreteria');
assert.ok(/length\(btrim\(coalesce\(p_motivo, ''\)\)\) < 5/.test(sql2), 'col motivo');
assert.ok(/if rett then\n\s*v_es := r\.esercizio; v_num := r\.numero;/.test(sql2), 'la rettifica tiene il numero');
assert.ok(/v_ver := coalesce\(r\.versione, 0\) \+ 1;/.test(sql2), 'versione +1');
assert.ok(/v_cap := coalesce\(r\.ore_autorizzate, i\.ore\);/.test(sql2), 'il tetto restano le ore autorizzate, anche alla rettifica');
assert.ok(/if rett and i\.stato <> 'eseguito' then/.test(sql2) && /Ore non aggiornate/.test(sql2), 'incarico chiuso: le ore non si toccano');
assert.ok(/new\.versione is distinct from old\.versione/.test(sql2) && /new\.inviato_il is distinct from old\.inviato_il/.test(sql2), 'versione e invio li scrive solo il sistema');
assert.ok(/stato in \('bozza', 'riaperto'\)/.test(sql2), 'sul riaperto si scrive');
assert.ok(/create table if not exists public\.consulenze_rapporti_invii/.test(sql2) && /create table if not exists public\.consulenze_rapporti_allegati/.test(sql2));
assert.ok(!/create policy cralle_(ins|del)/.test(sql2), 'righe degli allegati: le crea e le toglie solo la funzione, insieme al file su Drive');

const ctx2 = { document: { getElementById: () => null, addEventListener: () => {} }, S: { user: { email: 'a@b.it' } } };
ctx2.window = ctx2; vm.createContext(ctx2); vm.runInContext(js, ctx2);
const C2 = ctx2.ConsRapp;
assert.strictEqual(C2.nomeFile({ tipo: 'incontro', impresa: 'Rossi srl', data: '2026-12-18', numero: 3, esercizio: '26-27', versione: 2, stato: 'definitivo' }),
  '2026_12_18_REL_Rossi_rapporto-consulenza_n3-26-27_rev2.pdf', 'la rettifica porta _revN');
assert.strictEqual(C2.nomeFile({ tipo: 'incontro', impresa: 'Rossi', data: '2026-12-18', numero: 3, esercizio: '26-27', versione: 1, stato: 'riaperto' }),
  '2026_12_18_REL_Rossi_rapporto-consulenza_n3-26-27_rev2_bozza.pdf', 'l\'anteprima del riaperto è una bozza della versione 2');
const d1 = C2.datiStampati({ tipo: 'incontro', data: '2026-12-18', indicazioni: 'a', argomenti: [], seguito: {} }, [{ cognome: 'Rossi' }], []);
const d2 = C2.datiStampati({ tipo: 'incontro', data: '2026-12-18', indicazioni: 'b', argomenti: [], seguito: {} }, [{ cognome: 'Rossi' }, { cognome: 'Bianchi' }], [{ tipo: 'foto', drive_id: 'x' }]);
const mod = C2.confronta(d1, d2);
assert.ok(mod.includes('Modificato: Indicazioni') && mod.includes('Aggiunto: Fotografie') && mod.some((m) => /Persone/.test(m)), 'le sezioni cambiate: ' + mod.join(' | '));
assert.strictEqual(C2.confronta(null, d2).length, 0, 'senza invio di prima non si inventano modifiche');
assert.ok(/\$\('cr-riapri'\)\.hidden = !\(def && window\.__isSegreteria\)/.test(js), 'il pulsante Riapri solo alla segreteria');
assert.ok(/sb\.rpc\('consulenza_riapri', \{ p_id: rap\.id, p_motivo: motivo\.trim\(\) \}\)/.test(js));
assert.ok(/✏️ Correggi il rapporto/.test(js), 'il tecnico ritrova il rapporto riaperto');
assert.ok(/RETTIFICA' \+ \(r\.stato === 'riaperto' \? ' \(bozza\)' : ''\) \+ ' — sostituisce integralmente/.test(js), 'il PDF lo dice in testa');
assert.ok(/Math\.min\(1, 1600 \/ Math\.max\(img\.naturalWidth, img\.naturalHeight\)\)/.test(js), 'le foto si riducono prima di caricarle');
assert.ok(/azione: 'carica'/.test(js) && /azione: 'scarica'/.test(js) && /azione: 'elimina'/.test(js));
assert.ok(!/sb\.storage/.test(js), 'niente su Supabase Storage: i file stanno su Drive');

/* ── la funzione: allegati e rettifica ── */
assert.ok(/b\?\.azione === 'scarica'/.test(fn) && /utente\.from\('consulenze_rapporti_allegati'\)/.test(fn), 'si scarica solo ciò che si vede');
assert.ok(/\.in\('stato', \['bozza', 'riaperto'\]\)/.test(fn), 'si carica e si toglie solo su bozza o riaperto, con l\'accesso di chi chiama');
assert.ok(!/type: 'anyone'/.test(fn), 'nessun link pubblico');
assert.ok(/trashed: true/.test(fn) && !/method: 'DELETE'/.test(fn), 'nel cestino di Drive, non cancellato');
assert.ok(/rett \? prima\.flatMap\(\(x: any\) => x\.inviato_a/.test(fn), 'la rettifica va anche a chi aveva la versione di prima');
assert.ok(/if \(peso > MAX_MAIL\) throw new Error/.test(fn), 'mail troppo pesante: non parte');
assert.ok(/from\('consulenze_rapporti_invii'\)\.insert/.test(fn), 'ogni invio resta registrato');

/* le frasi della mail e i file ammessi, eseguendo la funzione vera senza le librerie di rete */
(async () => {
  const os = require('os');
  const { pathToFileURL } = require('url');
  const sorg = fn.replace(/^import .*$/gm, '')
    + '\nfunction serve() {}\nfunction createClient() { return {} }\nasync function getToken() { return "" }\n';
  const tmp = path.join(os.tmpdir(), 'cons-fn-' + process.pid + '.mts');
  fs.writeFileSync(tmp, sorg);
  try {
    const m = await import(pathToFileURL(tmp).href);
    assert.ok(m.nomeAllegatoValido('documento', 'verbale.pdf', 'application/pdf'));
    assert.ok(m.nomeAllegatoValido('documento', 'DVR 2026.docx', ''));
    assert.ok(!m.nomeAllegatoValido('documento', 'fattura.pdf.exe', ''), 'gli eseguibili no');
    assert.ok(!m.nomeAllegatoValido('documento', 'script.js', ''));
    assert.ok(m.nomeAllegatoValido('foto', 'a.jpg', 'image/jpeg'));
    assert.ok(!m.nomeAllegatoValido('foto', 'a.gif', 'image/gif'));
    const r = { tipo: 'incontro', numero: 4, esercizio: '26-27', data: '2026-12-18', luogo: 'sede_formedil', impresa: 'Rossi', seguito: { formazione: true } };
    const pers = [{ nome: 'Mario', cognome: 'Rossi', email: 'm@r.it', riceve: true }];
    const a = m.testoMail(r, pers, { tecnico_nome: 'Nicola' }, {});
    assert.ok(!/RETTIFICA/.test(a.oggetto) && /Ufficio corsi/.test(a.html));
    const b = m.testoMail(r, pers, { tecnico_nome: 'Nicola' }, {}, { dataPrima: '2026-12-18T10:00:00Z', modifiche: ['Modificato: Indicazioni'], nota: 'Aggiunta una persona' });
    assert.ok(/^FORMEDIL Padova -AREA SICUREZZA E SALUTE- RETTIFICA Rapporto di consulenza n\. 4\/26-27/.test(b.oggetto), b.oggetto);
    assert.ok(/già trasmesso il 18\/12\/2026, è stato rettificato/.test(b.html) && /<li>Modificato: Indicazioni<\/li>/.test(b.html));
    assert.ok(/sostituisce integralmente/.test(b.html) && /Nota: Aggiunta una persona/.test(b.html) && !/Ufficio corsi/.test(b.html));
    const q = m.testoMail({ ...r, tipo: 'quesito' }, pers, {}, {}, { dataPrima: '2026-12-18' });
    assert.ok(/la risposta al Vostro quesito n\. 4\/26-27, già trasmessa il 18\/12\/2026, è stata rettificata/.test(q.html), q.html);
    console.log('ok consulenza-rapporto');
  } finally { fs.unlinkSync(tmp); }
})().catch((e) => { console.error(e); process.exit(1); });

