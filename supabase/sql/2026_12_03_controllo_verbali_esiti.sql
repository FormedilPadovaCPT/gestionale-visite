-- (03/12/2026, chiesto dall'utente) I VERBALI «DA DECIDERE» FERMANO LA FATTURA ANCHE NEL DATABASE.
--
-- Il caso: la fattura 61 di Caon (n° 900) stava fra le «Fatture ferme per verbali da sistemare» della Zona
-- Coordinatore per sei verbali che il controllo segnala e su cui nessuno ha ancora deciso (0066, 0074, 0091,
-- 0093, 0094, 0117), ma nell'app segreteria «Approva» era acceso. Il controllo dei verbali gira nel browser
-- (controllo-verbale.js, riepilogo-verbali.js: una sola copia dei controlli, voluta così il 20/09) e il database
-- conosceva solo le questioni aperte, i verbali riaperti e le visite fuori procedura. Fino al 02/12 non serviva:
-- approvava il Coordinatore, e il controllo partiva al suo clic su «Approva». Dal 02/12 approva la segreteria,
-- e nell'app segreteria quel controllo non c'era.
--
-- La soluzione: chi esegue il controllo ne SCRIVE L'ESITO qui (visite_controllo_esiti, una riga per verbale,
-- riscritta a ogni controllo). Lo scrivono la Zona Coordinatore del gestionale e l'app segreteria quando apre una
-- fattura, con gli stessi file del gestionale. Da qui:
--   · visite_pendenze_aperte, e quindi fattura_questioni_aperte, il trigger, i mandati e l'avviso al Coordinatore,
--     contano anche il verbale che il controllo segnala e che non ha nessuna decisione (stessa regola di
--     nonDecisi in questioni-verbali.js: una qualunque riga in visite_questioni vale come decisione);
--   · per APPROVARE serve che ogni verbale della fattura abbia un controllo più recente della sua ultima modifica
--     (l'app segreteria lo rifà aprendo la fattura): senza, il database rifiuta. Non vale per il mandato, così le
--     fatture già approvate prima di oggi non restano ferme per un controllo che allora non si registrava.
--   · l'avviso push al Coordinatore alla verifica parte solo se dei verbali fermano la fattura, col testo giusto
--     (dal 02/12 il Coordinatore non approva).

create table if not exists public.visite_controllo_esiti (
  visita_id      text primary key references public.visite(visita_id) on delete cascade,
  avvisi         jsonb not null default '[]'::jsonb check (jsonb_typeof(avvisi) = 'array'),
  n_avvisi       integer generated always as (jsonb_array_length(avvisi)) stored,
  controllato_il timestamptz not null default now(),
  controllato_da text not null default 'sistema',
  origine        text
);
comment on table public.visite_controllo_esiti is
  'Esito dell''ultimo controllo di coerenza di ogni verbale (controllo-verbale.js), scritto da chi lo esegue: '
  'Zona Coordinatore del gestionale e app segreteria. Un verbale con avvisi e senza decisione in visite_questioni '
  'ferma la fattura (visite_pendenze_aperte). Unità = il verbale, mai la persona: niente conteggi per tecnico (VAL).';

alter table public.visite_controllo_esiti enable row level security;
drop policy if exists vce_leggi on public.visite_controllo_esiti;
create policy vce_leggi on public.visite_controllo_esiti for select to authenticated
  using (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione());
revoke all on public.visite_controllo_esiti from anon;
grant select on public.visite_controllo_esiti to authenticated;

-- scrive l'esito del controllo: [{visita_id, avvisi:[{chi, testo}]}]; solo Coordinatore e segreteria
create or replace function public.visite_controllo_registra(p_esiti jsonb, p_origine text default null)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  n integer;
  v_chi text := coalesce(auth.jwt() ->> 'email', 'sistema');
begin
  if not (public.is_coordinatore() or public.is_segreteria()) then
    raise exception 'L''esito del controllo dei verbali lo registrano solo il Coordinatore e la segreteria.';
  end if;
  if p_esiti is null or jsonb_typeof(p_esiti) <> 'array' then
    raise exception 'Esiti del controllo non validi: serve un elenco.';
  end if;
  insert into public.visite_controllo_esiti as c (visita_id, avvisi, controllato_il, controllato_da, origine)
  select e ->> 'visita_id',
         case when jsonb_typeof(e -> 'avvisi') = 'array' then e -> 'avvisi' else '[]'::jsonb end,
         now(), v_chi, p_origine
    from jsonb_array_elements(p_esiti) e
   where e ->> 'visita_id' is not null
     and exists (select 1 from public.visite v where v.visita_id = e ->> 'visita_id')
  on conflict (visita_id) do update
     set avvisi = excluded.avvisi, controllato_il = excluded.controllato_il,
         controllato_da = excluded.controllato_da, origine = excluded.origine;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.visite_controllo_registra(jsonb, text) from public, anon;
grant execute on function public.visite_controllo_registra(jsonb, text) to authenticated;

-- le pendenze di un elenco di verbali: le tre di prima più il verbale segnalato dal controllo e mai deciso
create or replace function public.visite_pendenze_aperte(p_visite text[])
 returns table(visita_id text, nr_verbale text, motivo text, dal timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select q.visita_id, q.nr_verbale,
         case q.esito when 'segnalata' then 'segnalato al tecnico, in attesa della risposta'
                      else 'il tecnico ha risposto, manca la decisione del Coordinatore' end,
         q.aperta_il
    from public.visite_questioni q
   where q.visita_id = any (p_visite) and q.esito in ('segnalata', 'risposta')
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  union all
  select r.visita_id, r.nr_verbale, 'verbale riaperto e non ancora richiuso dal tecnico', r.riaperto_il
    from public.visite_riaperture r
   where r.visita_id = any (p_visite) and r.richiuso_il is null
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  union all
  select v.visita_id, v.nr_verbale, 'visita fuori procedura da approvare o no dal Coordinatore', v.data_visita::timestamptz
    from public.visite v
   where v.visita_id = any (p_visite) and v.fp_tipo is not null and v.fp_esito is null and v.elimina = 0
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  union all
  select c.visita_id, v.nr_verbale,
         'da decidere: il controllo lo segnala (' ||
           coalesce((select string_agg(a ->> 'testo', ' / ') from jsonb_array_elements(c.avvisi) a), '') ||
           '); fallo passare o segnalalo al tecnico',
         c.controllato_il
    from public.visite_controllo_esiti c
    join public.visite v on v.visita_id = c.visita_id and v.elimina = 0
   where c.visita_id = any (p_visite) and c.n_avvisi > 0
     and not exists (select 1 from public.visite_questioni q where q.visita_id = c.visita_id)
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  order by 2
$function$;

-- i verbali di una fattura senza un controllo registrato dopo la loro ultima modifica
create or replace function public.fattura_verbali_da_controllare(p_fattura bigint)
 returns table(visita_id text, nr_verbale text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select distinct v.visita_id, v.nr_verbale
    from public.s_prestazioni p
    join public.visite v on v.visita_id = p.visita_id and v.elimina = 0
    left join public.visite_controllo_esiti c on c.visita_id = v.visita_id
   where p.fattura_id = p_fattura
     and (c.visita_id is null or c.controllato_il < coalesce(v.updated_at, '-infinity'::timestamptz))
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  order by 2
$function$;
revoke all on function public.fattura_verbali_da_controllare(bigint) from public, anon;
grant execute on function public.fattura_verbali_da_controllare(bigint) to authenticated;

create or replace function public.fatture_blocco_questioni()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  elenco text;
begin
  if new.stato in ('approvata', 'mandato') and new.stato is distinct from old.stato then
    select string_agg(distinct coalesce(x.nr_verbale, x.visita_id) || ' (' || x.motivo || ')', ', ') into elenco
      from public.fattura_questioni_aperte(array[new.id]) x;
    if elenco is not null then
      raise exception 'La fattura % non può andare in pagamento: ci sono verbali con pendenze aperte: %. Si chiudono nella Zona Coordinatore («Verbali da sistemare», «Visite fuori procedura»).',
        coalesce(new.numero, new.id::text), elenco;
    end if;
  end if;
  -- (03/12/2026) per approvare, ogni verbale deve avere un controllo più recente della sua ultima modifica
  if new.stato = 'approvata' and new.stato is distinct from old.stato then
    select string_agg(coalesce(x.nr_verbale, x.visita_id), ', ' order by x.nr_verbale) into elenco
      from public.fattura_verbali_da_controllare(new.id) x;
    if elenco is not null then
      raise exception 'La fattura % non si può ancora approvare: il controllo dei verbali % non è registrato o è precedente alla loro ultima modifica. Riapri la fattura nell''app segreteria, che lo rifà, e riprova.',
        coalesce(new.numero, new.id::text), elenco;
    end if;
  end if;
  return new;
end $function$;

-- l'avviso push al Coordinatore alla verifica: solo se dei verbali fermano la fattura, e col testo di dopo il 02/12
create or replace function public.push_da_fatture()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_a text;
begin
  begin
    if coalesce(new.importato_da_access, false) then return null; end if;
    if new.stato = 'verificata' and old.stato is distinct from new.stato
       and exists (select 1 from public.fattura_questioni_aperte(array[new.id])) then
      select lower(valore) into v_a from s_config where chiave = 'coordinatore_email';
      if coalesce(v_a, '') <> '' and v_a <> lower(coalesce(auth.jwt() ->> 'email', '')) then
        perform push_accoda(v_a, 'fattura_da_approvare', 'Fatture dei tecnici',
          'Una fattura è ferma per verbali da sistemare: li trovi nella Zona Coordinatore.', './?vista=admin', 'fattura-' || new.id);
      end if;
    end if;
    if new.pagata_il is not null and old.pagata_il is null then
      select lower(t.email) into v_a from tecnici t where t.tecnico_id = new.tecnico_id;
      perform push_accoda(v_a, 'fattura_pagata', 'Pagamento effettuato',
        'Una tua fattura risulta pagata: i dettagli nella mail che ti è arrivata.', './?vista=dashboard', 'fattura-' || new.id);
    end if;
  exception when others then raise warning 'push_da_fatture: %', sqlerrm; end;
  return null;
end $function$;
