-- 03/12/2026 — Conferenza e Commissione non autorizzano altre visite del ciclo (decisione 6 del controllo di
-- coerenza, decisa dall'utente: vale il testo d'aiuto «Decido», il database si allinea).
--
-- Alla 3ª visita con IPC medio il ciclo si ferma e il Coordinatore sceglie il seguito. Solo «visite 4ª e 5ª» e
-- «serie» autorizzano i ritorni a 22 giorni; «conferenza» (servizio a sé, con la sua autorizzazione) e
-- «Commissione» (apre una questione da decidere) no. Prima ciclo_proposta e ciclo_ricalcola_lotto contavano
-- autorizzate anche queste due, e il ritorno a 22 giorni ripartiva. Se dopo la conferenza o la Commissione serve
-- tornare, il Coordinatore cambia il seguito in «visite 4ª e 5ª» o «serie» (ciclo_percorso lo permette finché il
-- ciclo non è chiuso).
--
-- Al 03/12 nessun ciclo ha un percorso scelto: niente da ricalcolare.
-- Il resto delle due funzioni non cambia: si riscrive solo la riga dell'autorizzazione, e se la riga non c'è
-- (funzione cambiata nel frattempo) il file si ferma invece di andare avanti in silenzio.

do $$
declare
  f text;
  d text;
  n text;
  vecchio text := $x$in ('visite_4_5', 'serie', 'conferenza', 'commissione')$x$;
  nuovo text := $x$in ('visite_4_5', 'serie')$x$;
begin
  foreach f in array array['public.ciclo_proposta(text, date, text, text[], text[], text, integer, text)',
                           'public.ciclo_ricalcola_lotto(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if (length(d) - length(replace(d, vecchio, ''))) / length(vecchio) <> 1 then
      raise exception '%: la riga dell''autorizzazione non c''è una volta sola', f;
    end if;
    n := replace(d, vecchio, nuovo);
    execute n;
  end loop;
end $$;

-- Nella Zona Coordinatore un ciclo con conferenza o Commissione resta «fermo» (nessun ritorno): sta fra i fermi,
-- con la tendina per cambiare il seguito e i pulsanti Risolto / Non risolto (cicli-visita.js), e non si ripete
-- fra quelli «in percorso», che ora sono solo i cicli ripartiti con visite 4ª-5ª o serie.
do $$
declare
  d text;
  vecchio text := $x$from cic c where c.stato <> 'chiuso' and c.percorso is not null and c.percorso <> 'nessuno')$x$;
  nuovo text := $x$from cic c where c.stato not in ('chiuso', 'fermo') and c.percorso is not null and c.percorso <> 'nessuno')$x$;
begin
  d := pg_get_functiondef('public.cicli_coord(date, date)'::regprocedure);
  if (length(d) - length(replace(d, vecchio, ''))) / length(vecchio) <> 1 then
    raise exception 'cicli_coord: la riga dei cicli in percorso non c''è una volta sola';
  end if;
  execute replace(d, vecchio, nuovo);
end $$;
