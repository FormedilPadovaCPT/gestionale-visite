-- (03/12/2026, deciso dall'utente: «a 30 per tutte») Il «tempo adeguato» dopo l'archiviazione di un cantiere è
-- di 30 GIORNI PER TUTTE LE IMPRESE, iscritte C.E.I.V. o no. Prima: 30 giorni se l'impresa principale era C.E.I.V.
-- attiva, 90 negli altri casi (sospese comprese), decisione del 13/10/2026.
-- Perché: una regola sola, più semplice da spiegare ai tecnici; e lo stato in Cassa si leggeva dall'anagrafica di
-- oggi (cambia a ogni lista mensile, 6.011 imprese senza stato contavano come non iscritte). Al 03/12 la differenza
-- toccava 13 cantieri aperti archiviati da 30-89 giorni con impresa principale non C.E.I.V. attiva; nessuna visita
-- già etichettata cambia (dal 14/10 una sola visita fuori procedura, la 0111, di impresa C.E.I.V. attiva).
-- Il resto non cambia: rientro anticipato (più di 7 giorni prima del rientro dovuto), ciclo fermo o critico,
-- numero di accesso letto dal verbale. Le visite già etichettate non si ricalcolano (il trigger rifà il controllo
-- solo se cambiano cantiere o data, o finché il verbale non è definitivo).
-- La risposta non porta più «ceiv_attiva»: fuori-procedura.js non la legge più.

create or replace function public.fp_controllo_int(p_cantiere_id text, p_data date, p_visita_id text default null::text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  u record; n_acc integer; n_tot integer; giorni integer; v_imp text;
  fin integer; passati integer; dovuto date; tipo text;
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
  select i.impresa_nome into v_imp from public.imprese i where i.impresa_id = u.impresa_id;
  passati := p_data - u.data_visita;
  if giorni is null then
    /* tempo adeguato dopo l'archiviazione: 30 giorni per tutte le imprese (03/12/2026) */
    fin := 30;
    if passati < fin then tipo := 'archiviato'; end if;
  else
    dovuto := coalesce(u.data_ritorno, u.data_visita + giorni);
    if p_data < dovuto - 7 then tipo := 'anticipato'; end if;
  end if;
  return jsonb_build_object(
    'fuori', tipo is not null, 'tipo', tipo,
    'archiviato', giorni is null, 'finestra_gg', fin, 'giorni_passati', passati,
    'rientro_dovuto', dovuto, 'rientro_giorni', giorni,
    'impresa', v_imp, 'accesso_nuovo', n_tot + 1,
    'ultima', jsonb_build_object('visita_id', u.visita_id, 'nr_verbale', u.nr_verbale, 'data_visita', u.data_visita,
      'ipc', coalesce(nullif(upper(u.ipc), ''), 'NR'), 'accesso', n_acc, 'ciclo_visita', u.ciclo_visita, 'tecnico', u.tecnico, 'tecnico_id', u.tecnico_id,
      'data_ritorno', u.data_ritorno));
end $function$;
