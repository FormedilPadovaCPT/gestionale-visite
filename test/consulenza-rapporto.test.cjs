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
const vuota = sctx.statConsulenze.costruisci({ totale: 0 }, sctx.statConsulenze.periodo('2026/2027'));
assert.ok(/Nessun rapporto di consulenza definitivo/.test(vuota));
const piena = sctx.statConsulenze.costruisci({ totale: 4, incontri: 3, quesiti: 1, minuti_incontro: 270, con_impresa: 4, ceiv: 2,
  seguito_formazione: 1, seguito_sopralluogo: 0, seguito_incontro: 0, per_argomento: [{ descrizione: 'DVR <b>', n: 3 }], per_luogo: { cantiere: 3 } }, sctx.statConsulenze.periodo(''));
assert.ok(/4,5 h/.test(piena) && /50%/.test(piena) && /DVR &lt;b&gt;/.test(piena), 'ore, quota C.E.I.V. e testi protetti');
assert.ok(!/tecnico_id|per_tecnico/.test(stat), 'nessun numero per singolo tecnico');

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

console.log('ok consulenza-rapporto');
