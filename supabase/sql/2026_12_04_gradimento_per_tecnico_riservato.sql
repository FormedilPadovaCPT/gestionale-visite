-- 04/12/2026, punto B7 del controllo di coerenza (approvato dall'utente).
-- Il gradimento dei sopralluoghi del SINGOLO tecnico (dash_questionari con p_tecnico) lo vedono solo quel
-- tecnico, il Coordinatore e la segreteria. Prima la funzione, SECURITY DEFINER, lo dava a chiunque fosse
-- personale, scavalcando la policy di s_questionari_sopralluogo (riservata alla segreteria).
-- Il gradimento complessivo (p_tecnico nullo) resta a tutto il personale, come prima: lo usano la pagina
-- Statistiche, il Report visite e dash_commissione.
-- Chi chiede il gradimento di un altro riceve un ERRORE, non un elenco vuoto: «nessun questionario» sarebbe
-- falso (regola del 19/09: una lettura negata non è «nessuno»).
-- La visibilità dei verbali fra tecnici e per Direzione e Consiglio resta com'è: deciso dall'utente il 04/12.
-- Tecnica: la funzione passa da sql a plpgsql per poter rifiutare prima di calcolare; il calcolo è lo stesso,
-- ricavato dalla definizione nel database. Permessi invariati (authenticated, service_role).

do $$
declare
  def text := pg_get_functiondef('public.dash_questionari(date,date,text,integer,text)'::regprocedure);
  conta int;
begin
  conta := (length(def) - length(replace(def, 'LANGUAGE sql', ''))) / length('LANGUAGE sql');
  if conta <> 1 then raise exception 'dash_questionari: «LANGUAGE sql» non c''è una volta sola (%)', conta; end if;
  conta := (length(def) - length(replace(def, E'AS $function$\n  with vis as materialized', ''))) / length(E'AS $function$\n  with vis as materialized');
  if conta <> 1 then raise exception 'dash_questionari: l''inizio del corpo non è quello atteso'; end if;
  if right(rtrim(def, E'\n'), length(E'  );\n$function$')) <> E'  );\n$function$' then
    raise exception 'dash_questionari: la fine del corpo non è quella attesa';
  end if;

  def := replace(def, 'LANGUAGE sql', 'LANGUAGE plpgsql');
  def := replace(def, E'AS $function$\n  with vis as materialized', E'AS $function$\nbegin\n'
    || E'  /* (04/12/2026, punto B7) il gradimento del singolo tecnico: solo lui, il Coordinatore e la segreteria */\n'
    || E'  if p_tecnico is not null and p_tecnico is distinct from public.mio_tecnico_id()::text\n'
    || E'     and not (public.is_coordinatore() or public.is_segreteria()) then\n'
    || E'    raise exception ''Il gradimento di un singolo tecnico lo vedono solo il tecnico stesso, il Coordinatore e la segreteria.'';\n'
    || E'  end if;\n'
    || E'  return (\n  with vis as materialized');
  def := left(rtrim(def, E'\n'), length(rtrim(def, E'\n')) - length(E'  );\n$function$'))
    || E'  ));\nend\n$function$';
  execute def;
end $$;
