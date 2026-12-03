// node test/riepilogo-verbali.test.cjs
const assert = require('assert');
const { analizza } = require('../controllo-verbale.js');
const { riepiloga, mesePredefinito, ultimoGiorno } = require('../riepilogo-verbali.js');

const OGGI = '2026-09-20';
const v = (o) => ({ visita_id: 1, nr_verbale: 'CPT/25_26/0001', data_visita: '2026-09-10', acc_cant: '1', tecnico_id: 'T1', cantiere_id: 'C1', impresa_id: 'I1', ...o });

/* un verbale pulito non compare */
{
  const r = riepiloga([v({ oss_tec: 'Cantiere in fase di getto.' })], [], {}, analizza, OGGI);
  assert.strictEqual(r.esaminati, 1);
  assert.deepStrictEqual(r.daSistemare, []);
}

/* una NC senza nota compare, con il testo dell'avviso */
{
  const visite = [v({ visita_id: 2, nr_verbale: 'CPT/25_26/0002', data_ritorno: '2026-09-13' })];
  const chk = [{ visita_id: 2, codice: '3.1', valore: 'NC+', nota: null }];
  const r = riepiloga(visite, chk, { '3.1': 'Parapetti' }, analizza, OGGI);
  assert.strictEqual(r.daSistemare.length, 1);
  assert.ok(r.daSistemare[0].avvisi.some((a) => a.chi === 'nc-senza-nota'));
  assert.ok(r.daSistemare[0].avvisi.some((a) => /Parapetti/.test(a.testo)), 'usa la descrizione della voce, non il codice');
}

/* la nota di gruppo (…_N) conta come nota: niente avviso */
{
  const chk = [{ visita_id: 1, codice: 'DOC_GEN_004', valore: 'NC-', nota: null },
    { visita_id: 1, codice: 'DOC_GEN_N', valore: null, nota: 'Non presente il POS' }];
  const r = riepiloga([v({ data_ritorno: '2026-09-13' })], chk, {}, analizza, OGGI);
  assert.deepStrictEqual(r.daSistemare, []);
}

/* due verbali lo stesso giorno, stesso cantiere e stesso tecnico: si vede dal lotto,
   senza interrogare di nuovo il database */
{
  const visite = [v({ visita_id: 1, nr_verbale: 'A' }), v({ visita_id: 2, nr_verbale: 'B' })];
  const r = riepiloga(visite, [], {}, analizza, OGGI);
  assert.strictEqual(r.daSistemare.length, 2, 'entrambi segnalati');
  assert.ok(JSON.stringify(r.daSistemare).includes('doppione') || JSON.stringify(r.daSistemare).includes('lotto'));
}
/* tecnici diversi nello stesso giorno sono normali: nessun avviso */
{
  const visite = [v({ visita_id: 1, nr_verbale: 'A' }), v({ visita_id: 2, nr_verbale: 'B', tecnico_id: 'T2' })];
  assert.deepStrictEqual(riepiloga(visite, [], {}, analizza, OGGI).daSistemare, []);
}

/* l'ordine è per numero di verbale, non per tecnico */
{
  const visite = [
    v({ visita_id: 1, nr_verbale: 'CPT/25_26/0010', tecnico_id: 'T2', qual_ppre: 'Titolare' }),
    v({ visita_id: 2, nr_verbale: 'CPT/25_26/0002', tecnico_id: 'T1', qual_ppre: 'Titolare' }),
  ];
  const r = riepiloga(visite, [], {}, analizza, OGGI);
  assert.deepStrictEqual(r.daSistemare.map((x) => x.visita.nr_verbale), ['CPT/25_26/0002', 'CPT/25_26/0010']);
}

/* REGRESSIONE, la regola che tiene lo strumento dalla parte giusta:
   l'esito è per verbale e non contiene nessuna aggregazione per persona */
{
  const visite = [v({ visita_id: 1, qual_ppre: 'Titolare' }), v({ visita_id: 2, nr_verbale: 'X', cantiere_id: 'C2', qual_ppre: 'Titolare' })];
  const r = riepiloga(visite, [], {}, analizza, OGGI);
  assert.deepStrictEqual(Object.keys(r).sort(), ['daSistemare', 'esaminati']);
  for (const x of r.daSistemare) assert.deepStrictEqual(Object.keys(x).sort(), ['avvisi', 'visita']);
  const testo = JSON.stringify(r);
  assert.ok(!/punteggio|classifica|per_tecnico|totaleTecnico/i.test(testo), 'nessun punteggio o totale per tecnico');
}

/* un errore su un verbale non fa saltare il riepilogo degli altri */
{
  const rotto = () => { throw new Error('boom'); };
  const r = riepiloga([v({})], [], {}, rotto, OGGI);
  assert.strictEqual(r.daSistemare.length, 1);
  assert.ok(/Non sono riuscito a controllare/.test(r.daSistemare[0].avvisi[0].testo));
}

/* il mese predefinito è quello chiuso, e l'ultimo giorno è giusto anche a febbraio */
{
  assert.ok(/^\d{4}-\d{2}$/.test(mesePredefinito()));
  assert.strictEqual(ultimoGiorno('2026-02'), '2026-02-28');
  assert.strictEqual(ultimoGiorno('2024-02'), '2024-02-29');
  assert.strictEqual(ultimoGiorno('2026-09'), '2026-09-30');
}

/* (03/11/2026) la visita fuori procedura NON approvata entra fra i verbali da sistemare; approvata o ancora da
   decidere no (quella da decidere la ferma il database, fattura_questioni_aperte) */
{
  const pulito = { oss_tec: 'Cantiere in fase di getto.' };
  const r = riepiloga([
    v({ ...pulito, visita_id: 'n', cantiere_id: 'C1', fp_tipo: 'archiviato', fp_esito: 'non_approvata' }),
    v({ ...pulito, visita_id: 'a', cantiere_id: 'C2', fp_tipo: 'archiviato', fp_esito: 'approvata' }),
    v({ ...pulito, visita_id: 'd', cantiere_id: 'C3', fp_tipo: 'anticipato', fp_esito: null }),
  ], [], {}, analizza, OGGI);
  assert.deepStrictEqual(r.daSistemare.map((x) => x.visita.visita_id), ['n'], 'solo la non approvata');
  assert.ok(/fuori procedura non approvata/.test(r.daSistemare[0].avvisi.map((a) => a.testo).join(' ')), 'con il suo motivo');
}

/* (03/11/2026) il database ferma la fattura anche per la visita fuori procedura da decidere, e lo dice */
{
  const sql = require('fs').readFileSync(require('path').join(__dirname, '..', 'supabase', 'sql', '2026_11_03_fatture_pendenze_coordinatore.sql'), 'utf8');
  assert.ok(/v\.fp_tipo is not null and v\.fp_esito is null/.test(sql), 'fuori procedura da decidere = pendenza della fattura');
  assert.ok(/Visite fuori procedura/.test(sql), 'il messaggio dice dove si chiude');
  assert.ok(/fp_tipo, fp_esito[,']/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'riepilogo-verbali.js'), 'utf8')), 'il riepilogo legge i campi del fuori procedura');
}

/* (03/12/2026) dal 1° ottobre la regola dei ritorni si legge sulla visita del ciclo, come al salvataggio del verbale.
   Caso vero: verbali di Caon al 2° accesso, 1ª visita del ciclo, IPC basso, ritorno a 21 giorni: previsto (22 giorni),
   ma il riepilogo giudicava sull'accesso e diceva «ritorno non dovuto», fermando la fattura. */
{
  const basso = (id) => [{ visita_id: id, codice: '3.1', valore: 'OSS', nota: 'Segnaletica da completare' }];
  const base = { data_visita: '2026-11-03', data_ritorno: '2026-11-24', acc_cant: '2', oss_tec: 'Cantiere in fase di getto.' };
  const r = riepiloga([
    v({ ...base, visita_id: 'ciclo1', cantiere_id: 'C1', ciclo_visita: 1, ciclo_rientro_giorni: 22 }),
    v({ ...base, visita_id: 'ciclo2', cantiere_id: 'C2', ciclo_visita: 2, ciclo_rientro_giorni: null }),
    v({ ...base, visita_id: 'storico', cantiere_id: 'C3' }),
  ], [...basso('ciclo1'), ...basso('ciclo2'), ...basso('storico')], {}, analizza, '2026-12-03');
  const ritorno = (id) => (r.daSistemare.find((x) => x.visita.visita_id === id) || { avvisi: [] }).avvisi.map((a) => a.chi);
  assert.ok(!ritorno('ciclo1').includes('ritorno-non-dovuto'), '1ª visita del ciclo con IPC basso: il ritorno è previsto');
  assert.ok(ritorno('ciclo2').includes('ritorno-non-dovuto'), '2ª visita del ciclo con IPC basso: niente ritorno');
  assert.ok(ritorno('storico').includes('ritorno-non-dovuto'), 'senza ciclo resta la regola sul numero di accesso');
  const testo = r.daSistemare.find((x) => x.visita.visita_id === 'ciclo2').avvisi.find((a) => a.chi === 'ritorno-non-dovuto').testo;
  assert.ok(/2ª visita del ciclo/.test(testo), 'e il testo dice che giudica sulla visita del ciclo');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'riepilogo-verbali.js'), 'utf8');
  assert.ok(/ciclo_visita, ciclo_rientro_giorni[,']/.test(src), 'il riepilogo legge il ciclo dal database');
}

/* (03/12/2026, punto B4) gli stessi dati del salvataggio */
{
  /* un verbale dello stesso cantiere e giorno fuori dal lotto (letto dal database), col tecnico come secondo */
  const altre = [{ visita_id: 9, nr_verbale: 'Z', cantiere_id: 'C1', data_visita: '2026-09-10', impresa_id: 'I1', tecnico_id: 'T9', tecnico2_id: 'T1' }];
  const r = riepiloga([v({ nom_ppre: 'Luca Bianchi', qual_ppre: 'Titolare' })], [], {}, analizza, OGGI, altre);
  assert.ok(r.daSistemare.length === 1 && r.daSistemare[0].avvisi.some((a) => a.chi === 'doppione' && /Z/.test(a.testo)),
    'vede il verbale dello stesso giorno fuori dal lotto, anche col tecnico come secondo');
  /* uno eliminato non conta, uno di un altro giorno nemmeno */
  const r2 = riepiloga([v({ nom_ppre: 'Luca Bianchi', qual_ppre: 'Titolare' })], [], {}, analizza, OGGI,
    [{ ...altre[0], elimina: 1 }, { ...altre[0], visita_id: 10, data_visita: '2026-09-11' }]);
  assert.deepStrictEqual(r2.daSistemare, []);
  /* le figure: stesso nome e cognomi quasi uguali */
  const r3 = riepiloga([v({ nom_ppre: 'Luca Bianchi', qual_ppre: 'Titolare', csp_nome: 'Mario', csp_cog: 'Rossini', cse_nome: 'Mario', cse_cog: 'Rossino' })], [], {}, analizza, OGGI);
  assert.ok(r3.daSistemare.length === 1 && r3.daSistemare[0].avvisi.some((a) => a.chi === 'nomi-simili'), 'controlla le figure');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'riepilogo-verbali.js'), 'utf8');
  assert.ok(/tecnico2_id/.test(src) && /rl_titolo, rl_nome, rl_cog/.test(src) && /altriStessoGiorno/.test(src), 'legge figure e verbali dello stesso giorno dal database');
}

console.log('riepilogo-verbali: tutti i controlli passati');
