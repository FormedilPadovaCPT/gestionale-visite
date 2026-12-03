-- 03/12/2026, punto B3 del controllo di coerenza (approvato dall'utente).
-- 1. L'esito del controllo dei verbali lo calcola il browser e vinceva l'ultimo che scriveva: una pagina aperta
--    con lo script di prima di un cambio di regole rimetteva gli esiti vecchi (sulla fattura 900 tornavano i cinque
--    «ritorno non dovuto»). Ora ogni esito porta la VERSIONE del controllo (ControlloVerbale.VERSIONE in
--    controllo-verbale.js) e il database rifiuta una versione più vecchia dell'ultima già registrata: basta che una
--    pagina aggiornata registri una volta, e le vecchie devono ricaricare. Le pagine senza versione (script di prima
--    del 03/12) passano solo finché nessuno ha registrato con una versione.
-- 2. Una questione chiusa («fatto passare», «risolta») nascondeva per sempre gli avvisi del verbale, anche se il
--    verbale veniva modificato dopo. Ora la decisione copre solo il verbale com'era: se è stato modificato dopo la
--    chiusura, torna «da decidere». Lo stesso criterio della freschezza in fattura (visite.updated_at).
--    Casi al 03/12: nessuno (gli 8 verbali fatti passare non sono più stati toccati).
-- Permessi delle due funzioni come prima (authenticated, service_role).

alter table public.visite_controllo_esiti add column if not exists versione integer;
comment on column public.visite_controllo_esiti.versione is
  'Versione del controllo che ha calcolato l''esito (ControlloVerbale.VERSIONE). visite_controllo_registra rifiuta versioni più vecchie dell''ultima registrata (03/12/2026).';

drop function if exists public.visite_controllo_registra(jsonb, text);
create or replace function public.visite_controllo_registra(p_esiti jsonb, p_origine text default null, p_versione integer default null)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  n integer;
  v_chi text := coalesce(auth.jwt() ->> 'email', 'sistema');
  v_max integer;
begin
  if not (public.is_coordinatore() or public.is_segreteria()) then
    raise exception 'L''esito del controllo dei verbali lo registrano solo il Coordinatore e la segreteria.';
  end if;
  if p_esiti is null or jsonb_typeof(p_esiti) <> 'array' then
    raise exception 'Esiti del controllo non validi: serve un elenco.';
  end if;
  select max(versione) into v_max from public.visite_controllo_esiti;
  if v_max is not null and (p_versione is null or p_versione < v_max) then
    raise exception 'Questa pagina usa un controllo dei verbali più vecchio (versione %, ultima registrata %): ricarica la pagina (Ctrl+F5) e riprova. L''esito non è stato registrato.',
      coalesce(p_versione::text, 'senza numero'), v_max;
  end if;
  insert into public.visite_controllo_esiti as c (visita_id, avvisi, controllato_il, controllato_da, origine, versione)
  select e ->> 'visita_id',
         case when jsonb_typeof(e -> 'avvisi') = 'array' then e -> 'avvisi' else '[]'::jsonb end,
         now(), v_chi, p_origine, p_versione
    from jsonb_array_elements(p_esiti) e
   where e ->> 'visita_id' is not null
     and exists (select 1 from public.visite v where v.visita_id = e ->> 'visita_id')
  on conflict (visita_id) do update
     set avvisi = excluded.avvisi, controllato_il = excluded.controllato_il,
         controllato_da = excluded.controllato_da, origine = excluded.origine, versione = excluded.versione;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.visite_controllo_registra(jsonb, text, integer) from public, anon;
grant execute on function public.visite_controllo_registra(jsonb, text, integer) to authenticated, service_role;

do $$
declare
  def text := pg_get_functiondef('public.visite_pendenze_aperte(text[])'::regprocedure);
  vecchio text := $x$     and not exists (select 1 from public.visite_questioni q where q.visita_id = c.visita_id)$x$;
  nuovo text := $x$     and not exists (select 1 from public.visite_questioni q where q.visita_id = c.visita_id
                       and (q.esito in ('segnalata', 'risposta')
                            or coalesce(q.chiusa_il, 'infinity'::timestamptz) >= coalesce(v.updated_at, '-infinity'::timestamptz)))$x$;
begin
  if (length(def) - length(replace(def, vecchio, ''))) / length(vecchio) <> 1 then
    raise exception 'visite_pendenze_aperte: la riga da correggere non c''è una volta sola';
  end if;
  execute replace(def, vecchio, nuovo);
end $$;
