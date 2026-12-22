-- Statistiche «💬 Consulenze»: TUTTE le richieste, non solo quelle col rapporto (22/12/2026, chiesto dall'utente).
--
-- Fino al 22/12 dash_consulenze contava solo consulenze_rapporti (31 righe): una pagina quasi vuota, mentre le
-- richieste di consulenza, i quesiti e le informazioni registrati dal 2013 sono circa 350. Ora si contano:
--   - gli incarichi di tipo consulenza, quesito o informazioni (la stessa definizione della maschera del rapporto);
--   - quelli col tipo vuoto in Access che però hanno un rapporto o sono stati letti come consulenze;
--   - le pratiche di consulenza della segreteria chiuse SENZA incarico (con incarico conta l'incarico, una volta sola);
--     quelle scartate no.
-- Il periodo è quello della RICHIESTA. I rapporti dello storico restano come sono.
--
-- L'ESITO dello storico Access sta scritto a mano nelle note: le note sono state lette una per una il 22/12/2026 e il
-- risultato è in consulenze_lettura, con questi criteri:
--   scritta          la risposta è stata mandata per iscritto, o il suo testo è agli atti
--   telefono         la nota dice che si è risposto al telefono (o a voce), o sono «Informazioni» della segreteria senza
--                    mail di risposta, date per telefono (detto dall'utente)
--   incontro         incontro o visita con una data di svolgimento agli atti
--   non_riuscita     impresa non interessata, appuntamento mai fissato, pratica chiusa senza risposta
--   non_documentato  la nota manca, o non dice com'è finita: NON vuol dire che non si sia risposto
-- Le richieste nuove non passano da qui: il loro esito viene dal rapporto, dall'incarico o dalla pratica.

create table if not exists public.consulenze_lettura (
  incarico_id bigint primary key references public.incarichi(id) on delete cascade,
  esito text check (esito in ('scritta', 'telefono', 'incontro', 'non_riuscita', 'non_documentato')),
  argomento text check (argomento in ('covid', 'formazione', 'inail', 'mog', 'attrezzature', 'documenti', 'dvr', 'adempimenti',
    'rls', 'dpi', 'cantiere', 'vigilanza', 'patente', 'verbali')),
  seguita_da text check (seguita_da in ('segreteria', 'tecnici', 'altro')),
  letto_il date not null default date '2026-12-22'
);
comment on table public.consulenze_lettura is
  'Esito e argomento delle richieste di consulenza storiche, letti dalle note una per una (22/12/2026). L''argomento c''è solo dove l''oggetto era vuoto o «Altro».';
alter table public.consulenze_lettura enable row level security;
revoke all on public.consulenze_lettura from anon, authenticated;
grant select on public.consulenze_lettura to authenticated;
drop policy if exists clett_sel on public.consulenze_lettura;
create policy clett_sel on public.consulenze_lettura for select to authenticated using ((select public.is_segreteria()));

insert into public.consulenze_lettura (incarico_id, esito)
select i::bigint, v.esito from (values
  ('scritta', '58 62 63 66 71 72 73 76 82 85 89 90 96 97 105 115 119 121 127 132 136 137 141 142
    143 145 146 150 154 157 167 183 185 189 197 231 232 240 283 293 308 322 323 324 325 327 331 340
    341 342 343 348 350 358 368 398 399 400 402 405 408 414 419 424 425 426 429 435 449 456 463 464
    468 488 490 516 517 518 519 520 523 539 540 545 548 553 555 556 602 612 616 618 620 651 663 679
    713 715 724 726 758 759 760 762 769 846 860 862 888 890 894 897 907 912 913 914 915 916 939 941
    944 945 946 949 960 963 964 1021 1027'),
  ('telefono', '29 54 61 78 80 87 98 103 108 123 129 130 174 180 249 251 300 311 321 328 330 332 337 344
    349 356 407 427 431 432 434 453 525 526 537 547 550 598 603 605 610 635 636 655 662 675 744 745
    755 767 812 814 861 936 938 1007 1034 1067'),
  ('incontro', '31 57 107 116 117 299 316 317 319 326 334 335 367 372 373 374 375 376 377 378 379 395 396 397
    401 404 454 524 549 799 969'),
  ('non_riuscita', '140 196 246 248 269 346 381 383 384 385 386 387 389 390 391 392 393 394 409 531 552 600 601 608
    815'),
  ('non_documentato', '21 27 51 70 83 84 86 88 91 92 93 94 102 106 110 111 147 152 156 166 176 179 181 192
    216 217 218 219 220 228 230 234 235 252 292 296 302 309 318 329 351 359 380 403 418 428 433 452
    455 457 458 474 481 489 521 522 538 557 576 596 613 614 615 654 674 754 764 770 854 863 937 940
    948 952 953 955 976 1017')
) v(esito, numeri), regexp_split_to_table(v.numeri, '\s+') i
on conflict (incarico_id) do update set esito = excluded.esito;

insert into public.consulenze_lettura (incarico_id, argomento)
select i::bigint, v.argomento from (values
  ('formazione', '62 63 66 97 183 196 197 341 398 400 403 405 407 408 424 425 428 429 431 432 458 618 745 755
    757 759 760 761 846 888'),
  ('covid', '311 330 331 348 399'),
  ('attrezzature', '61 80'),
  ('adempimenti', '54 73 744 762 955'),
  ('inail', '111'),
  ('documenti', '171 349 1026'),
  ('mog', '251 452 767'),
  ('rls', '516 553'),
  ('patente', '1019 1021 1023 1024 1027'),
  ('verbali', '82 143 248 296 456 463 552 600 601 602 662 674 679 1017')
) v(argomento, numeri), regexp_split_to_table(v.numeri, '\s+') i
on conflict (incarico_id) do update set argomento = excluded.argomento;

/* le «Informazioni» della segreteria senza una mail di risposta sono state date per telefono: lo ha detto l'utente il
   19/12/2026, le note da sole non lo dicono */
update public.consulenze_lettura set esito = 'telefono'
 where esito = 'non_documentato' and incarico_id in (166, 176, 309, 351, 359, 380, 403, 418, 428, 433, 452, 455, 458, 474, 481, 538, 613, 614, 754, 770, 854);

/* l'unica richiesta intestata al Direttore: né segreteria né tecnici */
update public.consulenze_lettura set seguita_da = 'altro' where incarico_id = 489;

create or replace function public.dash_consulenze(p_da date default null, p_a date default null)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare res jsonb;
begin
  if not (public.is_personale() or public.is_viewer()) then return null; end if;
  with rap as (
    select * from public.consulenze_rapporti where stato in ('definitivo', 'storico')
  ), tutte as materialized (
    /* gli incarichi */
    select 'i' || i.id as k, i.data_richiesta::date as data, i.impresa_id, coalesce(i.oggetto, '') as oggetto, l.argomento as letto,
      case when r.tipo = 'incontro' then 'incontro' when r.tipo = 'quesito' then 'scritta'
           when l.esito is not null then l.esito
           when i.esito_senza_visita is not null then 'non_riuscita'
           when i.stato = 'aperto' then 'in_corso' else 'non_documentato' end as esito,
      case when l.seguita_da is not null then l.seguita_da
           when lower(coalesce(i.tecnico_email, '')) in ('cpt@formedilpadova.it', 'cptpd@did.formedilpadova.it') then 'segreteria'
           when coalesce(btrim(i.tecnico_nome), '') = '' and coalesce(i.tecnico_email, '') = '' then 'altro' else 'tecnici' end as chi,
      case when i.tipo_richiesta ~ 'in sede Impresa|in Cantiere' and i.tipo_richiesta ~ 'Consulenza' then 'azienda'
           when i.tipo_richiesta ~ 'in sede CPT' then 'sede'
           when i.tipo_richiesta ~ 'Telefonica|Quesito' or i.tipo_richiesta is null then 'quesito' else 'informazioni' end as tipo
      from public.incarichi i
      left join public.consulenze_lettura l on l.incarico_id = i.id
      left join rap r on r.incarico_id = i.id
     where i.tipo_richiesta ~ 'Consulenza|Quesito' or i.tipo_richiesta ~ '^Informazioni($|;)' or r.id is not null
        or (i.tipo_richiesta is null and l.incarico_id is not null)
    union all
    /* le pratiche della segreteria senza incarico */
    select 'p' || c.id, (coalesce(c.timestamp_modulo, c.importato_il) at time zone 'Europe/Rome')::date, c.impresa_id,
      concat_ws('; ', c.tipi_consulenza, case when coalesce(c.tipi_consulenza, '') = '' then c.quesito end), null,
      case when c.aut_stato = 'respinta' then 'non_riuscita'
           when c.stato in ('chiusa', 'eseguita') and c.protocollo_out_id is not null then 'scritta'
           when c.stato = 'eseguita' and c.luogo in ('sede_impresa', 'sede_cpt') then 'incontro'
           when c.stato in ('chiusa', 'eseguita') and c.luogo = 'telefonica' then 'telefono'
           when c.stato in ('chiusa', 'eseguita') then 'non_documentato'
           else 'in_corso' end,
      'segreteria',
      case c.luogo when 'sede_impresa' then 'azienda' when 'sede_cpt' then case when c.data_intervento is null then 'quesito' else 'sede' end else 'quesito' end
      from public.s_consulenze c where c.incarico_id is null and c.stato <> 'scartata'
  ), temi(codice, nome, ordine, cerca) as (values
    ('covid', 'COVID-19', 1, 'covid'),
    ('formazione', 'Formazione e corsi', 2, '^cors[oi]|formazione|conferenza di cantiere|sicura-mente'),
    ('inail', 'Bandi INAIL e riduzione del tasso', 3, 'bando (isi|fipit)|OT ?2[34]'),
    ('mog', 'Asseverazione e modelli organizzativi', 4, 'asseverazione|sistemi di gestione|^audit'),
    ('attrezzature', 'Attrezzature, gru e ponteggi', 5, 'pontegg|opere provvisionali|macchine|attrezzature|sollevamento|gru$|impianti elettrici'),
    ('documenti', 'POS, PSC e documenti di cantiere', 6, 'documentazione di cantiere|redazione p[os][sc]|subappalto'),
    ('dvr', 'Valutazione dei rischi e DVR', 7, 'valutazione dei rischi|^dvr|microclima|rischio chimico'),
    ('adempimenti', 'Adempimenti, ruoli e responsabilità', 8, 'check-up|diritti e doveri|^assunzione del ruolo|delega di funzioni|^consulenza salute'),
    ('rls', 'RLS e RLST', 9, '^RLS'),
    ('dpi', 'Dispositivi di protezione individuale', 10, 'DPI'),
    ('patente', 'Patente a crediti e badge di cantiere', 11, 'patente a crediti|badge'),
    ('cantiere', 'Organizzazione del cantiere e strade', 12, 'accantieramento|scavi|cantieri stradali|traffico|segnaletica'),
    ('vigilanza', 'Ispezioni e organi di vigilanza', 13, 'organi di vigilanza'),
    ('verbali', 'Verbali di visita e dati delle imprese', 14, null),
    ('altro', 'Altro o non indicato', 99, null)
  ), coppie as materialized (
    select t.k, btrim(v) as v from tutte t cross join lateral regexp_split_to_table(t.oggetto, ';') v where btrim(v) <> ''
  ), voci as materialized (
    /* ogni voce diversa si confronta una volta sola coi temi: prima si rifaceva per ogni richiesta (2,2 secondi) */
    select d.v, te.codice from (select distinct v from coppie) d join temi te on d.v ~* te.cerca
  ), per_tema as materialized (
    select k, array_agg(distinct codice) as codici
      from (select c.k, v.codice from coppie c join voci v on v.v = c.v
            union all select k, letto from tutte where letto is not null) x group by k
  ), p as materialized (
    select t.k, t.data, t.impresa_id, t.esito, t.chi, t.tipo, coalesce(pt.codici, array['altro']) as codici,
      coalesce('covid' = any(pt.codici), false) as covid,
      (extract(year from t.data) - case when extract(month from t.data) < 10 then 1 else 0 end)::int as es,
      (p_da is null or t.data >= p_da) and (p_a is null or t.data <= p_a) as dentro
      from tutte t left join per_tema pt on pt.k = t.k
  ), nel as materialized (select * from p where dentro
  ), chi as materialized (
    select i.impresa_id, i.piva from public.imprese i where i.impresa_id in (select impresa_id from nel)
  ), cassa as materialized (
    /* stesso aggancio di ceiv_aggancio() (codice fiscale, poi partita IVA), ma sulle sole imprese delle richieste:
       quella aggancia tutta l'anagrafica e a freddo costava secondi, fino al limite di tempo del database */
    select cf, piva from public.ceiv_lista where stato in ('Attiva', 'Sospesa')
  ), ce as (
    select c.impresa_id from chi c join cassa l on l.cf = c.impresa_id
    union select c.impresa_id from chi c join cassa l on l.piva = c.impresa_id
    union select c.impresa_id from chi c join cassa l on l.piva = c.piva
  )
  select jsonb_build_object(
    'totale', (select count(*) from nel),
    'covid', (select count(*) from nel where covid),
    'imprese', (select count(distinct impresa_id) from nel where impresa_id is not null),
    'con_impresa', (select count(*) from nel where impresa_id is not null),
    'ceiv', (select count(*) from nel where impresa_id in (select impresa_id from ce)),
    'dal', (select min(data) from tutte),
    'per_esito', coalesce((select jsonb_object_agg(esito, n) from (select esito, count(*) n from nel group by 1) x), '{}'::jsonb),
    'per_chi', coalesce((select jsonb_object_agg(chi, n) from (select chi, count(*) n from nel group by 1) x), '{}'::jsonb),
    'per_tipo', coalesce((select jsonb_object_agg(tipo, n) from (select tipo, count(*) n from nel group by 1) x), '{}'::jsonb),
    'per_argomento', coalesce((select jsonb_agg(jsonb_build_object('codice', te.codice, 'descrizione', te.nome, 'n', x.n) order by (te.codice = 'altro'), x.n desc, te.ordine)
       from (select c.codice, count(*) n from nel cross join lateral unnest(nel.codici) as c(codice) group by 1) x join temi te on te.codice = x.codice), '[]'::jsonb),
    /* l'andamento è sempre di tutti gli esercizi, qualunque periodo si scelga */
    'andamento', coalesce((select jsonb_agg(jsonb_build_object('es', es, 'n', n, 'covid', c, 'scritta', s, 'telefono', te, 'incontro', inc,
         'non_riuscita', nr, 'non_documentato', nd, 'in_corso', ic) order by es)
       from (select es, count(*) n, count(*) filter (where covid) c, count(*) filter (where esito = 'scritta') s,
         count(*) filter (where esito = 'telefono') te, count(*) filter (where esito = 'incontro') inc,
         count(*) filter (where esito = 'non_riuscita') nr, count(*) filter (where esito = 'non_documentato') nd,
         count(*) filter (where esito = 'in_corso') ic from p where es is not null group by es) x), '[]'::jsonb),
    /* i rapporti scritti col gestionale (dal 19/12/2026): solo qui ci sono ore e seguito */
    'rapporti', (select jsonb_build_object('n', count(*), 'incontri', count(*) filter (where tipo = 'incontro'),
         'minuti', coalesce(sum(durata_min) filter (where tipo = 'incontro'), 0),
         'formazione', count(*) filter (where (seguito->>'formazione')::boolean),
         'sopralluogo', count(*) filter (where (seguito->>'sopralluogo')::boolean),
         'incontro', count(*) filter (where (seguito->>'incontro')::boolean))
       from rap where stato = 'definitivo' and (p_da is null or data >= p_da) and (p_a is null or data <= p_a))
  ) into res;
  return res;
end $function$;
revoke all on function public.dash_consulenze(date, date) from public, anon;
grant execute on function public.dash_consulenze(date, date) to authenticated;
