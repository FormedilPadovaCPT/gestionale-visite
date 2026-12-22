-- 22/12/2026 (sì dell'utente) — dash_ver_visite e dash_macroaree più leggere, stessi risultati.
-- Prima il database rileggeva la tabella delle voci per ogni riga di check-list: 670.000 blocchi sullo storico completo.
-- Ora sceglie prima le visite, poi conta, e le voci le legge una volta: 71.000 blocchi, da 0,65-1,1 secondi a 0,17.
-- Provate in transazione annullata: stesse righe con quattro filtri e con l'accesso di tutti i 24 utenti.
-- I filtri e le regole di visibilità (solo_proprie, is_personale) non cambiano.

create or replace function public.dash_ver_visite(p_da date default null, p_a date default null, p_tecnico text default null, p_tipo integer default null, p_ipc text default null)
 returns table(visita_id text, ver bigint)
 language sql stable security definer set search_path to 'public'
as $function$
  with vis as materialized (select public.solo_proprie() s, public.mio_tecnico_id() me, public.cantieri_extra_miei() cx),
  voci as materialized (select cv.codice from checklist_voci cv where cv.zona_osserv between 1 and 10),
  scelte as materialized (
    select v.visita_id from visite v cross join vis
    where (select public.is_personale()) and v.elimina is distinct from 1
      and (not vis.s or v.tecnico_id = vis.me or v.tecnico2_id = vis.me or v.cantiere_id = any(vis.cx))
      and (p_da is null or v.data_visita >= p_da)
      and (p_a is null or v.data_visita <= p_a)
      and (p_tecnico is null or v.tecnico_id::text = p_tecnico)
      and (p_tipo is null or v.tipo_accesso = p_tipo)
      and (p_ipc is null or (case when v.ipc in ('ALTO','MEDIO','BASSO') then v.ipc else 'NR' end) = p_ipc)
  )
  select s.visita_id, count(*) filter (where vc.valore = 'VER') as ver
  from scelte s join visite_checklist vc on vc.visita_id = s.visita_id
  where vc.codice in (select codice from voci)
  group by s.visita_id;
$function$;

create or replace function public.dash_macroaree(p_da date default null, p_a date default null, p_tecnico text default null, p_tipo integer default null, p_ipc text default null)
 returns table(zona integer, nc_plus bigint, nc_minus bigint, oss bigint, ver bigint)
 language sql stable security definer set search_path to 'public'
as $function$
  with vis as materialized (select public.solo_proprie() s, public.mio_tecnico_id() me, public.cantieri_extra_miei() cx),
  voci as materialized (select cv.codice, cv.zona_osserv::int as zona from checklist_voci cv where cv.zona_osserv between 1 and 10),
  scelte as materialized (
    select v.visita_id from visite v cross join vis
    where (select public.is_personale()) and v.elimina is distinct from 1
      and (not vis.s or v.tecnico_id = vis.me or v.tecnico2_id = vis.me or v.cantiere_id = any(vis.cx))
      and (p_da is null or v.data_visita >= p_da)
      and (p_a is null or v.data_visita <= p_a)
      and (p_tecnico is null or v.tecnico_id::text = p_tecnico)
      and (p_tipo is null or v.tipo_accesso = p_tipo)
      and (p_ipc is null or (case when v.ipc in ('ALTO','MEDIO','BASSO') then v.ipc else 'NR' end) = p_ipc)
  ), per_voce as materialized (
    select vc.codice, count(*) filter (where vc.valore = 'NC+') as p, count(*) filter (where vc.valore = 'NC-') as m,
      count(*) filter (where vc.valore = 'OSS') as o, count(*) filter (where vc.valore = 'VER') as v
    from scelte s join visite_checklist vc on vc.visita_id = s.visita_id
    group by vc.codice
  )
  select voci.zona, sum(p)::bigint as nc_plus, sum(m)::bigint as nc_minus, sum(o)::bigint as oss, sum(v)::bigint as ver
  from per_voce join voci on voci.codice = per_voce.codice
  group by voci.zona
  order by voci.zona;
$function$;
