-- ============================================================
-- CONSULENZE: RIAPERTURA, RETTIFICA, FOTO E ALLEGATI (19/12/2026)
--
-- Chiesto dall'utente il 19/12/2026, dopo la prima versione dei rapporti
-- (2026_12_19_consulenze_rapporti.sql):
-- - la SEGRETERIA può riaprire un rapporto definitivo se il tecnico ha
--   sbagliato o dimenticato qualcosa (consulenza_riapri, col motivo);
--   il tecnico, o la segreteria, lo corregge e con «Definitivo e invia»
--   riparte come RETTIFICA, come i verbali: stesso numero, versione +1,
--   il PDF dice che sostituisce integralmente quello inviato prima;
-- - ogni invio resta registrato in consulenze_rapporti_invii (a chi,
--   quando, quale PDF, che cosa è cambiato);
-- - foto e allegati del rapporto stanno su Drive, non su Supabase: qui
--   resta solo la riga (consulenze_rapporti_allegati con l'id del file).
--   Le foto vanno nel PDF, i documenti in allegato alla mail.
-- ============================================================

-- ── stato «riaperto», versione, chi ha riaperto e perché ──
alter table public.consulenze_rapporti drop constraint if exists consulenze_rapporti_stato_check;
alter table public.consulenze_rapporti add constraint consulenze_rapporti_stato_check
  check (stato in ('bozza', 'definitivo', 'riaperto'));
alter table public.consulenze_rapporti
  add column if not exists versione integer not null default 0,     -- 1 al primo definitivo, +1 a ogni rettifica
  add column if not exists riaperto_il timestamptz,
  add column if not exists riaperto_da text,
  add column if not exists motivo_riapertura text,                   -- interno: non va nel PDF né nella mail
  add column if not exists nota_rettifica text,                      -- per i destinatari, nella mail della rettifica
  add column if not exists allegati_cartella_id text;                -- la cartella Drive di foto e allegati

-- ── gli invii: uno per versione mandata ──
create table if not exists public.consulenze_rapporti_invii (
  id            bigint generated always as identity primary key,
  rapporto_id   bigint not null references public.consulenze_rapporti(id) on delete cascade,
  versione      integer not null,
  tipo          text not null check (tipo in ('invio', 'rettifica')),
  inviato_il    timestamptz not null default now(),
  inviato_da    text,
  inviato_a     text[],
  inviato_cc    text[],
  nome_file     text,
  pdf_drive_id  text,
  pdf_drive_url text,
  modifiche     text[],
  nota          text,
  dati          jsonb          -- i dati stampati di questa versione: la rettifica dopo si confronta con questi
);
create index if not exists consulenze_rapporti_invii_rapp_ix on public.consulenze_rapporti_invii (rapporto_id, versione);
alter table public.consulenze_rapporti_invii enable row level security;
drop policy if exists crinv_sel on public.consulenze_rapporti_invii;
create policy crinv_sel on public.consulenze_rapporti_invii for select to authenticated using (
  exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id));   -- la policy del rapporto decide
-- scrive solo la funzione send-rapporto-consulenza, con la chiave di servizio

-- ── foto e allegati: il file su Drive, qui la riga ──
create table if not exists public.consulenze_rapporti_allegati (
  id          bigint generated always as identity primary key,
  rapporto_id bigint not null references public.consulenze_rapporti(id) on delete cascade,
  tipo        text not null check (tipo in ('foto', 'documento')),
  nome        text not null,
  mime        text,
  dimensione  integer,
  drive_id    text not null,
  didascalia  text,
  alla_mail   boolean not null default true,     -- solo i documenti: vanno in allegato alla mail
  ordine      smallint not null default 0,
  caricato_da text,
  created_at  timestamptz not null default now()
);
create index if not exists consulenze_rapporti_allegati_rapp_ix on public.consulenze_rapporti_allegati (rapporto_id);
alter table public.consulenze_rapporti_allegati enable row level security;
drop policy if exists cralle_sel on public.consulenze_rapporti_allegati;
create policy cralle_sel on public.consulenze_rapporti_allegati for select to authenticated using (
  exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id));
-- didascalia, ordine e «alla mail» li cambia chi può modificare il rapporto; inserisce ed elimina la funzione
-- (il file su Drive va caricato o cestinato insieme alla riga)
drop policy if exists cralle_upd on public.consulenze_rapporti_allegati;
create policy cralle_upd on public.consulenze_rapporti_allegati for update to authenticated
  using (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato in ('bozza', 'riaperto')
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))))
  with check (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato in ('bozza', 'riaperto')
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))));

-- ── chi scrive: il tecnico anche sul riaperto ──
drop policy if exists crapp_upd on public.consulenze_rapporti;
create policy crapp_upd on public.consulenze_rapporti for update to authenticated
  using ((select public.is_segreteria()) or (tecnico_id = (select public.s_mio_tecnico_id()) and stato in ('bozza', 'riaperto')))
  with check ((select public.is_segreteria()) or (tecnico_id = (select public.s_mio_tecnico_id()) and stato in ('bozza', 'riaperto')));
drop policy if exists crpers_scr on public.consulenze_rapporti_persone;
create policy crpers_scr on public.consulenze_rapporti_persone for all to authenticated
  using (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato in ('bozza', 'riaperto')
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))))
  with check (exists (select 1 from public.consulenze_rapporti r where r.id = rapporto_id and r.stato in ('bozza', 'riaperto')
                 and ((select public.is_segreteria()) or r.tecnico_id = (select public.s_mio_tecnico_id()))));

-- ── la guardia: anche versione, riapertura e campi dell'invio li scrive solo il sistema ──
create or replace function public.tg_consulenze_rapporti_guard()
returns trigger language plpgsql set search_path = public as $$
declare sistema boolean := coalesce(current_setting('app.consulenza_sistema', true), '') = '1'
                           or current_user in ('service_role', 'postgres', 'supabase_admin');
begin
  if tg_op = 'UPDATE' and not sistema then
    if old.stato = 'definitivo' then
      raise exception 'Il rapporto di consulenza n. %/% è definitivo: non si modifica (la segreteria lo può riaprire)', old.numero, old.esercizio;
    end if;
    if new.stato is distinct from old.stato or new.numero is distinct from old.numero
       or new.esercizio is distinct from old.esercizio or new.versione is distinct from old.versione
       or new.riaperto_il is distinct from old.riaperto_il or new.riaperto_da is distinct from old.riaperto_da
       or new.motivo_riapertura is distinct from old.motivo_riapertura
       or new.inviato_il is distinct from old.inviato_il or new.pdf_drive_id is distinct from old.pdf_drive_id
       or new.allegati_cartella_id is distinct from old.allegati_cartella_id then
      raise exception 'Stato, numero, riapertura e invio del rapporto li scrivono solo «Definitivo e invia» e «Riapri»';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

-- ── «Riapri»: solo la segreteria, con il motivo ──
create or replace function public.consulenza_riapri(p_id bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.consulenze_rapporti;
  chi text := lower(coalesce(auth.jwt() ->> 'email', ''));
  riga text;
begin
  if not public.is_segreteria() then raise exception 'Un rapporto definitivo lo riapre solo la segreteria'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Scrivi perché lo riapri (che cosa va corretto)'; end if;
  select * into r from public.consulenze_rapporti where id = p_id for update;
  if not found then raise exception 'Rapporto % non trovato', p_id; end if;
  if r.stato = 'riaperto' then return jsonb_build_object('ok', true, 'gia', true); end if;
  if r.stato <> 'definitivo' then raise exception 'Il rapporto è ancora in bozza: si modifica senza riaprirlo'; end if;

  perform set_config('app.consulenza_sistema', '1', true);
  /* i campi dell'invio tornano vuoti: l'invio fatto resta in consulenze_rapporti_invii,
     e la versione corretta avrà il suo PDF e la sua mail */
  update public.consulenze_rapporti set stato = 'riaperto', riaperto_il = now(), riaperto_da = nullif(chi, ''),
    motivo_riapertura = btrim(p_motivo), nota_rettifica = null,
    nome_file = null, pdf_drive_id = null, pdf_drive_url = null, inviato_il = null, inviato_a = null, inviato_cc = null
  where id = r.id;
  perform set_config('app.consulenza_sistema', '', true);

  riga := to_char(current_date, 'DD/MM/YYYY') || ' — rapporto di consulenza n. ' || r.numero || '/' || r.esercizio
          || ' riaperto dalla segreteria per la rettifica: ' || btrim(p_motivo);
  perform set_config('app.incarico_sistema', '1', true);
  update public.incarichi set note_comunicazione = concat_ws(E'\n', note_comunicazione, riga) where id = r.incarico_id;
  perform set_config('app.incarico_sistema', '', true);
  update public.s_consulenze set note_ufficio = concat_ws(E'\n', note_ufficio, riga), updated_at = now()
   where id = r.consulenza_id;
  return jsonb_build_object('ok', true, 'numero', r.numero, 'esercizio', r.esercizio);
end $$;
revoke all on function public.consulenza_riapri(bigint, text) from public, anon;
grant execute on function public.consulenza_riapri(bigint, text) to authenticated;

-- ── «Definitivo e invia» anche sul riaperto: stesso numero, versione +1 (sostituisce quella del file di prima) ──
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
  rett boolean;
  v_ver int;
  v_cap numeric;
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
  rett := r.stato = 'riaperto';   -- (19/12/2026) correzione dopo la riapertura della segreteria: stesso numero, versione +1
  if not rett and i.stato <> 'aperto' then raise exception 'L''incarico n° % non è più aperto (stato: %)', i.id, i.stato; end if;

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
  if rett then
    v_es := r.esercizio; v_num := r.numero;      -- la rettifica tiene il suo numero
  else
    v_es := public.esercizio_breve(r.data);
    perform pg_advisory_xact_lock(hashtext('consulenze_rapporti_numero_' || v_es));
    select coalesce(max(numero), 0) + 1 into v_num from public.consulenze_rapporti where esercizio = v_es;
  end if;
  v_ver := coalesce(r.versione, 0) + 1;

  perform set_config('app.consulenza_sistema', '1', true);
  update public.consulenze_rapporti set stato = 'definitivo', numero = v_num, esercizio = v_es, versione = v_ver,
    consulenza_id = coalesce(consulenza_id, (select c.id from public.s_consulenze c where c.incarico_id = i.id order by c.id desc limit 1)),
    definitivo_il = now(), definitivo_da = coalesce(nullif(chi, ''), session_user),
    ore_autorizzate = coalesce(ore_autorizzate, i.ore), tariffa = coalesce(tariffa, i.corrispettivo)
  where id = r.id;
  perform set_config('app.consulenza_sistema', '', true);

  -- ore: si pagano le effettive fino alle autorizzate (decisione dell'utente del 19/12/2026)
  ore_eff := case when r.tipo = 'incontro' then round(r.durata_min / 60.0, 2) end;
  /* il tetto sono le ore AUTORIZZATE: alla rettifica l'incarico porta già le ore pagate la prima volta,
     quelle autorizzate stanno sul rapporto (copiate al primo definitivo) */
  v_cap := coalesce(r.ore_autorizzate, i.ore);
  ore_pag := case when coalesce(i.corrispettivo, 0) > 0 and ore_eff is not null
                  then least(ore_eff, coalesce(v_cap, ore_eff)) else i.ore end;
  if coalesce(i.corrispettivo, 0) > 0 and ore_eff is not null and v_cap is not null and ore_eff > v_cap then
    sopra := ' ⚠️ Durata effettiva ' || ore_eff || ' h, oltre le ' || v_cap || ' h autorizzate: si pagano le autorizzate, la segreteria decide se riconoscere le altre.';
  end if;

  riga := to_char(current_date, 'DD/MM/YYYY') || ' — rapporto di consulenza n. ' || v_num || '/' || v_es
          || case when rett then ' (rettifica, versione ' || v_ver || ')' else '' end
          || ' del ' || to_char(r.data, 'DD/MM/YYYY')
          || case when ore_eff is not null then ' (' || ore_eff || ' h)' else '' end || '.' || sopra;

  perform set_config('app.incarico_sistema', '1', true);
  if rett and i.stato <> 'eseguito' then
    /* l'incarico è già chiuso (o pagato): le ore non si toccano, lo si scrive */
    update public.incarichi set note_comunicazione = concat_ws(E'\n', note_comunicazione, riga
      || case when ore_pag is distinct from i.ore then ' Ore non aggiornate (' || coalesce(ore_pag::text, '—') || ' h invece di '
              || coalesce(i.ore::text, '—') || ' h): l''incarico è già ' || i.stato || ', decide la segreteria.' else '' end)
    where id = i.id;
  else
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
  end if;
  perform set_config('app.incarico_sistema', '', true);

  -- la pratica della segreteria riceve l'esito e il seguito proposto (lo decide la segreteria)
  seg := coalesce(r.seguito, '{}'::jsonb);
  sintesi := 'Rapporto n. ' || v_num || '/' || v_es || case when rett then ' (rettifica, versione ' || v_ver || ')' else '' end || ': '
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
                            'rettifica', rett, 'versione', v_ver,
                            'ore_pagate', ore_pag, 'oltre_autorizzate', sopra <> '');
end $$;
revoke all on function public.consulenza_definitivo(bigint) from public, anon;
grant execute on function public.consulenza_definitivo(bigint) to authenticated;
