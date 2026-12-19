-- 19/12/2026 — CONSULENZE E QUESITI NEL GESTIONALE: IL RAPPORTO DI CONSULENZA.
-- Chiesto dall'utente dopo la consulenza m11 Vittadello (resoconto scritto a mano da Visentini e protocollato).
-- Decisioni dell'utente, stesso giorno:
--   1. il rapporto ha una NUMERAZIONE PROPRIA per esercizio («Consulenza n. 1/26-27», riparte ogni 1° ottobre),
--      come i verbali: niente protocollo in uscita, lo manda il tecnico dall'app. La richiesta dell'impresa resta
--      protocollata in entrata;
--   2. si pagano le ORE EFFETTIVE fino a quelle autorizzate dal Direttore; se sono di più decide la segreteria;
--   3. solo consulenze (con incontro) e quesiti (risposta scritta o telefonica) dati dai nostri tecnici;
--      conferenze di cantiere e visite allo stage hanno già la loro strada, i quesiti a FORMEDIL Italia non sono servizi.
-- Disegno: 9_APPLICATIVI/Gestionale_Visite_APP/proposte_grafiche/2026_12_19_consulenze-nel-gestionale.html

-- ── vocabolari: argomenti (per le statistiche), documenti esaminati, ruoli delle persone ──
create table if not exists public.consulenze_voci (
  gruppo      text not null check (gruppo in ('argomento', 'documento', 'ruolo')),
  codice      text not null,
  descrizione text not null,
  ordine      smallint not null default 0,
  attivo      boolean not null default true,
  primary key (gruppo, codice)
);
alter table public.consulenze_voci enable row level security;
drop policy if exists cvoci_sel on public.consulenze_voci;
create policy cvoci_sel on public.consulenze_voci for select to authenticated using (public.is_personale());
drop policy if exists cvoci_scr on public.consulenze_voci;
create policy cvoci_scr on public.consulenze_voci for all to authenticated using (public.is_segreteria()) with check (public.is_segreteria());

insert into public.consulenze_voci (gruppo, codice, descrizione, ordine) values
  ('argomento', 'dvr',             'Valutazione dei rischi e DVR', 1),
  ('argomento', 'pos_psc',         'POS, PSC e documenti di cantiere', 2),
  ('argomento', 'ruoli',           'Ruoli e responsabilità', 3),
  ('argomento', 'coordinamento',   'Coordinamento e interferenze', 4),
  ('argomento', 'formazione',      'Formazione, informazione e addestramento', 5),
  ('argomento', 'stradali',        'Cantieri stradali e segnaletica', 6),
  ('argomento', 'ponteggi',        'Ponteggi e opere provvisionali', 7),
  ('argomento', 'attrezzature',    'Macchine, attrezzature e sollevamento', 8),
  ('argomento', 'dpi',             'DPI', 9),
  ('argomento', 'accantieramento', 'Accantieramento e layout', 10),
  ('argomento', 'sorveglianza',    'Sorveglianza sanitaria (adempimento)', 11),
  ('argomento', 'vigilanza',       'Ispezioni e prescrizioni', 12),
  ('argomento', 'inail',           'Agevolazioni INAIL (OT23, ISI, FIPIT)', 13),
  ('argomento', 'gestione',        'Sistemi di gestione, MOG e asseverazione', 14),
  ('argomento', 'patente',         'Patente a crediti', 15),
  ('argomento', 'altro',           'Altro', 99),
  ('documento', 'dvr',        'DVR', 1),
  ('documento', 'pos',        'POS', 2),
  ('documento', 'psc',        'PSC', 3),
  ('documento', 'pimus',      'PiMUS', 4),
  ('documento', 'duvri',      'DUVRI', 5),
  ('documento', 'attestati',  'Attestati di formazione', 6),
  ('documento', 'nomine',     'Nomine', 7),
  ('documento', 'procedure',  'Procedure interne', 8),
  ('documento', 'vigilanza',  'Verbali degli organi di vigilanza', 9),
  ('documento', 'altro',      'Altro', 99),
  ('ruolo', 'datore',     'Datore di lavoro', 1),
  ('ruolo', 'dirigente',  'Dirigente', 2),
  ('ruolo', 'rspp',       'RSPP', 3),
  ('ruolo', 'aspp',       'ASPP', 4),
  ('ruolo', 'preposto',   'Preposto', 5),
  ('ruolo', 'cse',        'CSE', 6),
  ('ruolo', 'csp',        'CSP', 7),
  ('ruolo', 'rls',        'RLS', 8),
  ('ruolo', 'rlst',       'RLST', 9),
  ('ruolo', 'consulente', 'Consulente esterno', 10),
  ('ruolo', 'tecnico',    'Impiegato tecnico', 11),
  ('ruolo', 'lavoratore', 'Lavoratore', 12),
  ('ruolo', 'altro',      'Altro', 99)
on conflict (gruppo, codice) do nothing;

-- ── il rapporto ──
create table if not exists public.consulenze_rapporti (
  id              bigint generated always as identity primary key,
  incarico_id     bigint not null references public.incarichi(id),
  consulenza_id   bigint references public.s_consulenze(id),
  tipo            text not null check (tipo in ('incontro', 'quesito')),
  stato           text not null default 'bozza' check (stato in ('bozza', 'definitivo')),
  esercizio       text,                 -- '26-27': l'esercizio dell'ente, 1/10-30/9, dalla data del rapporto
  numero          integer,              -- lo dà consulenza_definitivo, mai a mano
  tecnico_id      text not null references public.tecnici(tecnico_id),
  impresa_id      text,
  impresa         text,
  data            date,
  ora_inizio      time,
  ora_fine        time,
  durata_min      integer check (durata_min is null or durata_min between 1 and 1440),
  luogo           text check (luogo in ('sede_impresa', 'cantiere', 'sede_formedil', 'distanza')),
  modo_risposta   text check (modo_risposta in ('scritto', 'telefono')),
  indirizzo       text,
  comune          text,
  cantiere_id     text,
  quesito         text,
  risposta        text,
  argomenti       jsonb not null default '[]'::jsonb,   -- [{codice, testo}]
  documenti       text[] not null default '{}',
  documenti_altro text,
  indicazioni     text,
  norme           jsonb not null default '[]'::jsonb,   -- [{riferimento, vigente}]
  seguito         jsonb not null default '{}'::jsonb,   -- {formazione, formazione_testo, sopralluogo, sopralluogo_data, sopralluogo_testo, incontro, incontro_testo}
  ore_autorizzate numeric,
  tariffa         numeric,
  nome_file       text,
  pdf_drive_id    text,
  pdf_drive_url   text,
  inviato_il      timestamptz,
  inviato_a       text[],
  inviato_cc      text[],
  definitivo_il   timestamptz,
  definitivo_da   text,
  created_at      timestamptz not null default now(),
  creato_da       text,
  updated_at      timestamptz not null default now(),
  aggiornato_da   text,
  constraint consulenze_rapporti_numero_unico unique (esercizio, numero),
  constraint consulenze_rapporti_numero_coerente check ((stato = 'bozza') or (numero is not null and esercizio is not null))
);
-- un rapporto per incarico: riaprendo la maschera si riprende quello
create unique index if not exists consulenze_rapporti_incarico_uq on public.consulenze_rapporti (incarico_id);
create index if not exists consulenze_rapporti_consulenza_ix on public.consulenze_rapporti (consulenza_id);
create index if not exists consulenze_rapporti_tecnico_ix on public.consulenze_rapporti (tecnico_id);

create table if not exists public.consulenze_rapporti_persone (
  id            bigint generated always as identity primary key,
  rapporto_id   bigint not null references public.consulenze_rapporti(id) on delete cascade,
  persona_id    uuid references public.persone(persona_id),
  nome          text,
  cognome       text,
  ruolo         text,           -- codice di consulenze_voci (gruppo 'ruolo')
  ruolo_altro   text,
  organizzazione text,
  impresa_id    text,
  email         text,
  riceve        boolean not null default false,
  ordine        smallint not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists consulenze_rapporti_persone_rapp_ix on public.consulenze_rapporti_persone (rapporto_id);

-- ── chi vede e chi scrive ──
-- Vede: la segreteria, il Coordinatore, il Direttore e il tecnico autore. Scrive: il tecnico autore finché è bozza,
-- e la segreteria. Il definitivo non si tocca più (lo protegge il trigger sotto), tranne i campi dell'invio che
-- scrive la funzione send-rapporto-consulenza con la chiave di servizio.
alter table public.consulenze_rapporti enable row level security;
alter table public.consulenze_rapporti_persone enable row level security;

drop policy if exists crapp_sel on public.consulenze_rapporti;
create policy crapp_sel on public.consulenze_rapporti for select to authenticated using (
  (select public.is_segreteria()) or (select public.is_coordinatore()) or (select public.is_direttore())
  or tecnico_id = (select public.s_mio_tecnico_id()));
drop policy if exists crapp_ins on public.consulenze_rapporti;
create policy crapp_ins on public.consulenze_rapporti for insert to authenticated with check (
  stato = 'bozza' and numero is null and (
    (select public.is_segreteria())
    or (tecnico_id = (select public.s_mio_tecnico_id())
        and exists (select 1 from public.incarichi i where i.id = incarico_id
                    and lower(coalesce(i.tecnico_email, '')) = lower(coalesce((select auth.jwt()) ->> 'email', ''))))));
drop policy if exists crapp_upd on public.consulenze_rapporti;
create policy crapp_upd on public.consulenze_rapporti for update to authenticated
  using ((select public.is_segreteria()) or (tecnico_id = (select public.s_mio_tecnico_id()) and stato = 'bozza'))
  with check ((select public.is_segreteria()) or (tecnico_id = (select public.s_mio_tecnico_id()) and stato = 'bozza'));
drop policy if exists crapp_del on public.consulenze_rapporti;
create policy crapp_del on public.consulenze_rapporti for delete to authenticated
  using (stato = 'bozza' and ((select public.is_segreteria()) or tecnico_id = (select public.s_mio_tecnico_id())));

drop policy if exists crpers_sel on public.consulenze_rapporti_persone;
create policy crpers_sel on public.consulenze_rapporti_persone for select to authenticated using (
  exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id));   -- la policy del rapporto decide
drop policy if exists crpers_scr on public.consulenze_rapporti_persone;
create policy crpers_scr on public.consulenze_rapporti_persone for all to authenticated
  using (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato = 'bozza'
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))))
  with check (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato = 'bozza'
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))));

-- ── il definitivo non si cambia; stato e numero li scrive solo consulenza_definitivo ──
-- ⚠️ SENZA security definer: dentro una funzione definer current_user è sempre il proprietario, e il controllo
-- su chi scrive (utente dell'app o funzione di servizio) passerebbe sempre.
create or replace function public.tg_consulenze_rapporti_guard()
returns trigger language plpgsql set search_path = public as $$
declare sistema boolean := coalesce(current_setting('app.consulenza_sistema', true), '') = '1'
                           or current_user in ('service_role', 'postgres', 'supabase_admin');
begin
  if tg_op = 'UPDATE' then
    if old.stato = 'definitivo' and not sistema then
      raise exception 'Il rapporto di consulenza n. %/% è definitivo: non si modifica', old.numero, old.esercizio;
    end if;
    if not sistema and (new.stato is distinct from old.stato or new.numero is distinct from old.numero
                        or new.esercizio is distinct from old.esercizio) then
      raise exception 'Stato e numero del rapporto li dà solo «Definitivo e invia»';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists consulenze_rapporti_guard on public.consulenze_rapporti;
create trigger consulenze_rapporti_guard before update on public.consulenze_rapporti
  for each row execute function public.tg_consulenze_rapporti_guard();

-- ── l'esercizio dell'ente di una data: '26-27' per 1/10/2026-30/9/2027 ──
create or replace function public.esercizio_breve(d date)
returns text language sql immutable as $$
  select case when extract(month from d) >= 10
    then to_char(d, 'YY') || '-' || to_char(d + interval '1 year', 'YY')
    else to_char(d - interval '1 year', 'YY') || '-' || to_char(d, 'YY') end
$$;

-- ── «Definitivo e invia»: controlla, numera, chiude l'incarico, passa l'esito alla pratica ──
create or replace function public.consulenza_definitivo(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.consulenze_rapporti;
  i public.incarichi;
  chi text := lower(coalesce(auth.jwt() ->> 'email', ''));
  mancano text[] := '{}';
  n_dest int;
  v_num int;
  v_es text;
  ore_eff numeric;
  ore_pag numeric;
  riga text;
  sopra text := '';
  sintesi text;
  seg jsonb;
begin
  select * into r from public.consulenze_rapporti where id = p_id for update;
  if not found then raise exception 'Rapporto % non trovato', p_id; end if;
  select * into i from public.incarichi where id = r.incarico_id for update;
  if not (public.is_segreteria()
          or (chi <> '' and r.tecnico_id = public.s_mio_tecnico_id() and lower(coalesce(i.tecnico_email, '')) = chi)) then
    raise exception 'Il rapporto lo rende definitivo il tecnico a cui è assegnato l''incarico';
  end if;
  if r.stato = 'definitivo' then
    return jsonb_build_object('ok', true, 'gia', true, 'numero', r.numero, 'esercizio', r.esercizio,
                              'etichetta', 'n. ' || r.numero || '/' || r.esercizio);
  end if;
  if i.stato <> 'aperto' then raise exception 'L''incarico n° % non è più aperto (stato: %)', i.id, i.stato; end if;

  -- che cosa manca: lo si dice tutto insieme, non una cosa alla volta
  if r.data is null then mancano := array_append(mancano, 'la data'); elsif r.data > current_date then mancano := array_append(mancano, 'una data non nel futuro'); end if;
  if jsonb_array_length(coalesce(r.argomenti, '[]'::jsonb)) = 0 then mancano := array_append(mancano, 'almeno un argomento'); end if;
  if exists (select 1 from jsonb_array_elements(r.argomenti) a where a->>'codice' = 'altro' and length(btrim(coalesce(a->>'testo', ''))) < 3) then
    mancano := array_append(mancano, 'il testo dell''argomento «Altro»');
  end if;
  if r.tipo = 'incontro' then
    if r.luogo is null then mancano := array_append(mancano, 'il luogo'); end if;
    if coalesce(r.durata_min, 0) <= 0 then mancano := array_append(mancano, 'l''orario (dalle, alle)'); end if;
    if not exists (select 1 from public.consulenze_rapporti_persone p where p.rapporto_id = r.id) then
      mancano := array_append(mancano, 'almeno una persona presente');
    end if;
  else
    if length(btrim(coalesce(r.quesito, ''))) < 5 then mancano := array_append(mancano, 'il quesito'); end if;
    if length(btrim(coalesce(r.risposta, ''))) < 20 then mancano := array_append(mancano, 'la risposta'); end if;
    if r.modo_risposta is null then mancano := array_append(mancano, 'come hai risposto'); end if;
  end if;
  select count(*) into n_dest from public.consulenze_rapporti_persone p
   where p.rapporto_id = r.id and p.riceve and p.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  if n_dest = 0 then mancano := array_append(mancano, 'almeno un destinatario con l''indirizzo e-mail («riceve»)'); end if;
  if not exists (select 1 from public.tecnici t where t.tecnico_id = r.tecnico_id and coalesce(t.firma_url, '') <> '') then
    mancano := array_append(mancano, 'la tua firma scansionata (si carica dal profilo, come per i verbali)');
  end if;
  if array_length(mancano, 1) > 0 then
    raise exception 'Per rendere definitivo il rapporto manca: %', array_to_string(mancano, '; ');
  end if;

  -- il numero: progressivo dell'esercizio, sotto lucchetto perché due tecnici non prendano lo stesso
  v_es := public.esercizio_breve(r.data);
  perform pg_advisory_xact_lock(hashtext('consulenze_rapporti_numero_' || v_es));
  select coalesce(max(numero), 0) + 1 into v_num from public.consulenze_rapporti where esercizio = v_es;

  perform set_config('app.consulenza_sistema', '1', true);
  update public.consulenze_rapporti set stato = 'definitivo', numero = v_num, esercizio = v_es,
    consulenza_id = coalesce(consulenza_id, (select c.id from public.s_consulenze c where c.incarico_id = i.id order by c.id desc limit 1)),
    definitivo_il = now(), definitivo_da = coalesce(nullif(chi, ''), session_user),
    ore_autorizzate = coalesce(ore_autorizzate, i.ore), tariffa = coalesce(tariffa, i.corrispettivo)
  where id = r.id;
  perform set_config('app.consulenza_sistema', '', true);

  -- ore: si pagano le effettive fino alle autorizzate (decisione dell'utente del 19/12/2026)
  ore_eff := case when r.tipo = 'incontro' then round(r.durata_min / 60.0, 2) end;
  ore_pag := case when coalesce(i.corrispettivo, 0) > 0 and ore_eff is not null
                  then least(ore_eff, coalesce(i.ore, ore_eff)) else i.ore end;
  if coalesce(i.corrispettivo, 0) > 0 and ore_eff is not null and i.ore is not null and ore_eff > i.ore then
    sopra := ' ⚠️ Durata effettiva ' || ore_eff || ' h, oltre le ' || i.ore || ' h autorizzate: si pagano le autorizzate, la segreteria decide se riconoscere le altre.';
  end if;

  riga := to_char(current_date, 'DD/MM/YYYY') || ' — rapporto di consulenza n. ' || v_num || '/' || v_es
          || ' del ' || to_char(r.data, 'DD/MM/YYYY')
          || case when ore_eff is not null then ' (' || ore_eff || ' h)' else '' end || '.' || sopra;

  perform set_config('app.incarico_sistema', '1', true);
  update public.incarichi set
    stato = 'eseguito',
    eseguito_il = ((r.data + coalesce(r.ora_fine, time '12:00'))::timestamp at time zone 'Europe/Rome'),
    eseguito_da = coalesce(nullif(chi, ''), session_user),
    data_risposta = coalesce(data_risposta, r.data),
    ore = ore_pag,
    presa_visione_il = coalesce(presa_visione_il, now()), presa_visione_da = coalesce(presa_visione_da, nullif(chi, '')),
    accettato_il = coalesce(accettato_il, now()), accettato_da = coalesce(accettato_da, nullif(chi, '')),
    note_comunicazione = concat_ws(E'\n', note_comunicazione, riga)
  where id = i.id;
  perform set_config('app.incarico_sistema', '', true);

  -- la pratica della segreteria riceve l'esito e il seguito proposto (lo decide la segreteria)
  seg := coalesce(r.seguito, '{}'::jsonb);
  sintesi := 'Rapporto n. ' || v_num || '/' || v_es || ': '
    || coalesce((select string_agg(coalesce(v.descrizione, a->>'codice'), '; ')
                   from jsonb_array_elements(r.argomenti) a
                   left join public.consulenze_voci v on v.gruppo = 'argomento' and v.codice = a->>'codice'), '')
    || case when (seg->>'formazione')::boolean then '. Seguito: formazione' || coalesce(' (' || nullif(seg->>'formazione_testo', '') || ')', '') else '' end
    || case when (seg->>'sopralluogo')::boolean then '. Seguito: sopralluogo proposto'
            || coalesce(' il ' || to_char((seg->>'sopralluogo_data')::date, 'DD/MM/YYYY'), '')
            || coalesce(' (' || nullif(seg->>'sopralluogo_testo', '') || ')', '') || ' — da decidere in segreteria' else '' end
    || case when (seg->>'incontro')::boolean then '. Seguito: nuovo incontro' || coalesce(' (' || nullif(seg->>'incontro_testo', '') || ')', '') else '' end
    || '.';
  update public.s_consulenze set
    stato = 'eseguita',
    data_intervento = coalesce(data_intervento, r.data),
    esito_intervento = left(sintesi, 4000),
    risposta = case when r.tipo = 'quesito' then r.risposta else risposta end,
    risposta_da = case when r.tipo = 'quesito' then coalesce(nullif(chi, ''), risposta_da) else risposta_da end,
    note_ufficio = concat_ws(E'\n', note_ufficio, riga),
    updated_at = now()
  where id = r.consulenza_id or (r.consulenza_id is null and incarico_id = i.id);

  return jsonb_build_object('ok', true, 'numero', v_num, 'esercizio', v_es, 'etichetta', 'n. ' || v_num || '/' || v_es,
                            'ore_pagate', ore_pag, 'oltre_autorizzate', sopra <> '');
end $$;
revoke all on function public.consulenza_definitivo(bigint) from public, anon;
grant execute on function public.consulenza_definitivo(bigint) to authenticated;

-- ── l'incarico: ore e tariffa le scrive la segreteria (o la chiusura del rapporto), non il tecnico ──
-- Con il rapporto le ore pagate passano dall'incarico: il tecnico non deve poterle cambiare dall'API.
create or replace function public.tg_incarichi_guard()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if public.is_gestione_incarichi() then return new; end if;
  if coalesce(current_setting('app.incarico_sistema', true),'') = '1' then return new; end if;
  new.stato                  := old.stato;
  new.chiuso_il              := old.chiuso_il;
  new.chiuso_da              := old.chiuso_da;
  new.pratica_chiusa_origine := old.pratica_chiusa_origine;
  new.tecnico_email          := old.tecnico_email;
  new.tecnico_nome           := old.tecnico_nome;
  new.assegnato_il           := old.assegnato_il;   -- 07/10/2026: come il tecnico assegnato
  new.id                     := old.id;
  new.visita_id              := old.visita_id;
  new.eseguito_il            := old.eseguito_il;
  new.eseguito_da            := old.eseguito_da;
  new.visite_previste        := old.visite_previste;
  new.visite_fatte           := old.visite_fatte;
  new.esito_senza_visita     := old.esito_senza_visita;   -- 07/10/2026: si scrive solo con incarico_esito_senza_visita
  new.esito_data             := old.esito_data;
  new.esito_nota             := old.esito_nota;
  new.esito_il               := old.esito_il;
  new.esito_da               := old.esito_da;
  new.esito_pagare           := old.esito_pagare;          -- 12/10/2026: lo decide la segreteria (incarico_esito_chiudi)
  new.esito_pagare_motivo    := old.esito_pagare_motivo;
  new.esito_pagare_il        := old.esito_pagare_il;
  new.esito_pagare_da        := old.esito_pagare_da;
  new.cantiere_id            := old.cantiere_id;           -- 29/10/2026: per che cosa vale l'incarico lo decide la segreteria
  new.tutti_i_lotti          := old.tutti_i_lotti;
  new.impresa_id             := old.impresa_id;
  new.impresa                := old.impresa;
  new.ore                    := old.ore;                   -- 19/12/2026: ore e tariffa si pagano, le decide la segreteria
  new.corrispettivo          := old.corrispettivo;
  return new;
end; $function$;

-- ── impostazioni dell'invio ──
insert into public.s_config (chiave, valore) values
  ('consulenze_cartella', '2_AREE/Servizi_CPT/richieste/Richiesta CONSULENZE/rapporti'),
  ('consulenze_cc', 'cpt@formedilpadova.it')
on conflict (chiave) do nothing;

-- ── I dati della richiesta per il tecnico (19/12/2026) ──
-- s_consulenze la vede solo la segreteria: al tecnico a cui è assegnato l'incarico servono però il richiedente
-- (nome e e-mail, è il primo destinatario) e il testo del quesito. Si leggono da qui, solo per il SUO incarico.
create or replace function public.consulenza_dati_richiesta(p_incarico bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare chi text := lower(coalesce(auth.jwt() ->> 'email', '')); ok boolean;
begin
  select public.is_segreteria() or exists (select 1 from public.incarichi i where i.id = p_incarico
         and chi <> '' and lower(coalesce(i.tecnico_email, '')) = chi) into ok;
  if not ok then return null; end if;
  return (select to_jsonb(x) from (
    select c.id, c.ragione_sociale, c.impresa_id, c.rl_titolo, c.rl_nome, c.rl_cognome, c.email, c.telefono, c.cellulare,
           c.quesito, c.luogo, c.tipi_consulenza, c.note_modulo, c.corsia, c.timestamp_modulo
      from public.s_consulenze c where c.incarico_id = p_incarico order by c.id desc limit 1) x);
end $$;
revoke all on function public.consulenza_dati_richiesta(bigint) from public, anon;
grant execute on function public.consulenza_dati_richiesta(bigint) to authenticated;

-- ── Statistiche delle consulenze (19/12/2026) ──
-- Sui rapporti DEFINITIVI del periodo (data del rapporto). Un rapporto con più argomenti conta sotto ciascuno.
-- C.E.I.V.: impresa iscritta secondo la lista della Cassa (attiva o sospesa = iscritta, regola del 01/10/2026).
-- Nessun numero per singolo tecnico: la pagina la vedono anche Presidenza e Consiglio.
create or replace function public.dash_consulenze(p_da date default null, p_a date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not (public.is_personale() or public.is_viewer()) then return null; end if;
  with r as (
    select cr.* from public.consulenze_rapporti cr
     where cr.stato = 'definitivo' and (p_da is null or cr.data >= p_da) and (p_a is null or cr.data <= p_a)
  ), ce as (
    select distinct impresa_id from public.ceiv_aggancio() where stato in ('Attiva', 'Sospesa')
  ), arg as (
    select a->>'codice' codice, count(*) n from r, jsonb_array_elements(r.argomenti) a group by 1
  )
  select jsonb_build_object(
    'totale', (select count(*) from r),
    'incontri', (select count(*) from r where tipo = 'incontro'),
    'quesiti', (select count(*) from r where tipo = 'quesito'),
    'minuti_incontro', (select coalesce(sum(durata_min), 0) from r where tipo = 'incontro'),
    'con_impresa', (select count(*) from r where impresa_id is not null),
    'ceiv', (select count(*) from r where impresa_id in (select impresa_id from ce)),
    'seguito_formazione', (select count(*) from r where (seguito->>'formazione')::boolean),
    'seguito_sopralluogo', (select count(*) from r where (seguito->>'sopralluogo')::boolean),
    'seguito_incontro', (select count(*) from r where (seguito->>'incontro')::boolean),
    'dal', (select min(data) from public.consulenze_rapporti where stato = 'definitivo'),
    'per_argomento', coalesce((select jsonb_agg(jsonb_build_object('codice', arg.codice, 'descrizione', coalesce(v.descrizione, arg.codice), 'n', arg.n) order by arg.n desc, v.ordine)
                                 from arg left join public.consulenze_voci v on v.gruppo = 'argomento' and v.codice = arg.codice), '[]'::jsonb),
    'per_luogo', coalesce((select jsonb_object_agg(coalesce(luogo, modo_risposta, 'non indicato'), n) from (select luogo, modo_risposta, count(*) n from r group by 1, 2) x), '{}'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.dash_consulenze(date, date) from public, anon;
grant execute on function public.dash_consulenze(date, date) to authenticated;
