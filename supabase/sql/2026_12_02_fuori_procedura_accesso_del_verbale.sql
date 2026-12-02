-- (02/12/2026, chiesto dall'utente dopo la telefonata con Caon) Il controllo «fuori procedura» legge il numero
-- di accesso SCRITTO SUL VERBALE, come lo scadenzario del gestionale (calcRientroFormedil con v.acc_cant), il
-- promemoria del lunedì (ricontrolli_pendenti) e la lettera di incarico mensile della segreteria. Prima contava le
-- visite del cantiere: dove il verbale porta un numero diverso dal conteggio le due regole davano esiti opposti.
-- Caso: verbale 0117 di Caon del 27/11/2026 (I.M. Costruzioni, Saonara). L'ultima visita prima, la 0897 del
-- 24/09, porta «accesso 2» con IPC medio: per lo scadenzario rientro dovuto il 16/10, per il controllo (terza visita
-- contata) cantiere archiviato, quindi la 0117 usciva «fuori procedura». Al 02/12 sui 443 cantieri aperti con
-- l'ultima visita dello storico, 74 hanno il numero diverso dal conteggio e 15 un esito diverso.
-- Numero vuoto o non numerico = 1, come nello scadenzario (+acc || 1) e in fp_regola_giorni.
-- Le visite del ciclo (dal 1° ottobre 2026) non cambiano: lì decidono i giorni scritti dal database.

create or replace function public.fp_controllo_int(p_cantiere_id text, p_data date, p_visita_id text default null::text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  u record; n_acc integer; n_tot integer; giorni integer; v_cassa text; v_imp text;
  fin integer; passati integer; dovuto date; tipo text; v_ceiv boolean;
begin
  if p_cantiere_id is null or p_data is null then
    return jsonb_build_object('fuori', false, 'nota', 'cantiere o data mancanti');
  end if;
  select v.visita_id, v.nr_verbale, v.data_visita, v.ipc, v.tecnico_id, v.data_ritorno, v.impresa_id, v.acc_cant,
         v.ciclo_id, v.ciclo_visita, v.ciclo_esito, v.ciclo_rientro_giorni,
         coalesce(t.tecnico_cognome, '') as tecnico
    into u
  from public.visite v left join public.tecnici t on t.tecnico_id = v.tecnico_id
  where v.cantiere_id = p_cantiere_id and coalesce(v.elimina, 0) = 0 and v.data_visita is not null
    and v.data_visita <= p_data and (p_visita_id is null or v.visita_id <> p_visita_id)
  order by v.data_visita desc, v.nr_verbale desc nulls last
  limit 1;
  if not found then
    return jsonb_build_object('fuori', false, 'prima_visita', true, 'accesso_nuovo', 1);
  end if;
  /* il numero di accesso è quello scritto sul verbale, come nello scadenzario (02/12/2026) */
  n_acc := coalesce(nullif(nullif(regexp_replace(coalesce(u.acc_cant::text, ''), '\D', '', 'g'), ''), '0')::int, 1);
  select count(*) into n_tot from public.visite v
   where v.cantiere_id = p_cantiere_id and coalesce(v.elimina, 0) = 0 and v.data_visita is not null
     and v.data_visita <= p_data and (p_visita_id is null or v.visita_id <> p_visita_id);
  if u.ciclo_visita is not null and u.ciclo_esito in ('fermo', 'critico') then
    return jsonb_build_object('fuori', false, 'archiviato', false, 'ciclo', u.ciclo_esito, 'accesso_nuovo', n_tot + 1,
      'nota', case when u.ciclo_esito = 'fermo' then 'ciclo fermo: il seguito lo decide il Coordinatore' else 'cantiere critico proposto' end,
      'ultima', jsonb_build_object('visita_id', u.visita_id, 'nr_verbale', u.nr_verbale, 'data_visita', u.data_visita,
        'ipc', coalesce(nullif(upper(u.ipc), ''), 'NR'), 'accesso', n_acc, 'ciclo_visita', u.ciclo_visita, 'tecnico', u.tecnico, 'tecnico_id', u.tecnico_id));
  end if;
  giorni := public.visita_rientro_giorni(n_acc, u.ipc, u.ciclo_visita, u.ciclo_rientro_giorni);
  select i.stato_cassa, i.impresa_nome into v_cassa, v_imp from public.imprese i where i.impresa_id = u.impresa_id;
  v_ceiv := (v_cassa = 'Attiva');
  passati := p_data - u.data_visita;
  if giorni is null then
    fin := case when v_ceiv then 30 else 90 end;
    if passati < fin then tipo := 'archiviato'; end if;
  else
    dovuto := coalesce(u.data_ritorno, u.data_visita + giorni);
    if p_data < dovuto - 7 then tipo := 'anticipato'; end if;
  end if;
  return jsonb_build_object(
    'fuori', tipo is not null, 'tipo', tipo,
    'archiviato', giorni is null, 'finestra_gg', fin, 'giorni_passati', passati,
    'rientro_dovuto', dovuto, 'rientro_giorni', giorni,
    'ceiv_attiva', v_ceiv, 'impresa', v_imp, 'accesso_nuovo', n_tot + 1,
    'ultima', jsonb_build_object('visita_id', u.visita_id, 'nr_verbale', u.nr_verbale, 'data_visita', u.data_visita,
      'ipc', coalesce(nullif(upper(u.ipc), ''), 'NR'), 'accesso', n_acc, 'ciclo_visita', u.ciclo_visita, 'tecnico', u.tecnico, 'tecnico_id', u.tecnico_id,
      'data_ritorno', u.data_ritorno));
end $function$;

-- l'elenco dei rientri dovuti mostrato nell'avviso, con lo stesso numero di accesso
create or replace function public.fp_rientri_dovuti(p_email text default null::text)
 returns table(cantiere_id text, etichetta text, comune text, visita_id text, nr_verbale text, data_visita date, ipc text, accesso integer, rientro_il date, giorni integer, tipo text, tecnico_id text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with me as (
    select t.tecnico_id from public.tecnici t
     where p_email is not null and lower(t.email) = lower(p_email)
     order by coalesce(t.attivo, false) desc limit 1
  ), ult as (
    select distinct on (v.cantiere_id) v.cantiere_id, v.visita_id, v.nr_verbale, v.data_visita, v.ipc, v.data_ritorno, v.tecnico_id,
           v.acc_cant, v.ciclo_visita, v.ciclo_rientro_giorni
    from public.visite v join public.cantieri c on c.cantiere_id = v.cantiere_id
    where coalesce(v.elimina, 0) = 0 and v.cantiere_id is not null and v.data_visita is not null
      and coalesce(c.cantiere_chiuso, false) = false
    order by v.cantiere_id, v.data_visita desc, v.nr_verbale desc nulls last
  ), calc as (
    select u.*,
      coalesce(nullif(nullif(regexp_replace(coalesce(u.acc_cant::text, ''), '\D', '', 'g'), ''), '0')::int, 1) as n,
      coalesce(pt.a_tecnico_id, u.tecnico_id) as titolare
    from ult u left join public.v_pendenze_titolari pt on pt.visita_id = u.visita_id
  ), con_regola as (
    select c.*, public.visita_rientro_giorni(c.n, c.ipc, c.ciclo_visita, c.ciclo_rientro_giorni) as g from calc c
  )
  select r.cantiere_id, cc.cantiere_etichetta, cc.comune_nome, r.visita_id, r.nr_verbale, r.data_visita,
         coalesce(nullif(upper(r.ipc), ''), 'NR'), r.n,
         coalesce(r.data_ritorno, r.data_visita + r.g) as rientro_il,
         (coalesce(r.data_ritorno, r.data_visita + r.g) - current_date)::integer as giorni,
         case when r.g = 3 then 'urgente' else 'ordinaria' end as tipo,
         r.titolare
  from con_regola r join public.cantieri cc on cc.cantiere_id = r.cantiere_id
  where (select public.is_personale())
    and r.g is not null
    and (p_email is null or trim(p_email) = ''
         or r.titolare = (select tecnico_id from me)
         or cc.comune_nome in (select z.comune_nome from public.tecnici_zone z where lower(z.email) = lower(p_email)))
  order by 10, 6
$function$;
