-- ============================================================================
-- CANTIERI E IPC (05/12/2026, controllo di coerenza, sezione C gruppo 4, approvato dall'utente)
--
-- 1. «🏁 Cantiere finito» registrato su un incarico che ha il cantiere: si apre da sola la proposta di
--    chiusura del cantiere, con la data della constatazione, e la conferma il Coordinatore come le altre
--    (il programma propone, la persona conferma). Prima l'incarico passava a eseguito e il cantiere restava
--    aperto: il rientro rimaneva in Scadenze, nel promemoria e nella lettera. Se il tecnico ritira l'esito,
--    la proposta nata da quell'esito si chiude come respinta, con il motivo.
-- 2. fp_regola_giorni normalizza l'IPC come ciclo_regola: upper(trim()). Prima ' ALTO ' dava nessun ritorno.
--    Le funzioni JS fanno lo stesso (controllo-verbale.js, index.html, fatture-tecnici.js della segreteria).
-- 3. Su cantieri c'erano due controlli per la durata (1-8 e 1-7) e due per il tipo di opera (1-17 e 1-16):
--    valeva già il più stretto, quello della codifica nazionale dell'Osservatorio. Si tolgono i due larghi.
-- ============================================================================

-- ── 1. cantiere finito → proposta di chiusura ───────────────────────────────

alter table public.cantieri_proposte_chiusura add column if not exists incarico_id bigint references public.incarichi(id);
comment on column public.cantieri_proposte_chiusura.incarico_id is
  'L''incarico il cui esito «cantiere già finito» ha aperto la proposta (05/12/2026); null per le proposte scritte a mano.';

create or replace function public.incarico_esito_senza_visita(p_id bigint, p_esito text, p_data date, p_nota text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  i public.incarichi;
  chi text := lower(coalesce(auth.jwt() ->> 'email', ''));
  nota text := btrim(coalesce(p_nota, ''));
  etichetta text;
  riga text;
  v_proposta text;
  v_ultima date;
  v_nome text;
begin
  select * into i from public.incarichi where id = p_id for update;
  if not found then raise exception 'Incarico % non trovato', p_id; end if;
  if not (public.is_gestione_incarichi() or (chi <> '' and lower(coalesce(i.tecnico_email, '')) = chi)) then
    raise exception 'L''esito lo scrive il tecnico a cui è assegnato l''incarico';
  end if;
  if i.stato <> 'aperto' then raise exception 'L''incarico n° % non è più aperto', p_id; end if;
  if p_esito not in ('cantiere_finito', 'cantiere_non_trovato', 'altro') then raise exception 'Esito non valido'; end if;
  if p_data is null or p_data > current_date then raise exception 'Serve la data in cui sei andato, non nel futuro'; end if;
  if length(nota) < 10 then raise exception 'Scrivi che cosa hai trovato (almeno qualche parola): è quello che legge la segreteria'; end if;
  etichetta := case p_esito when 'cantiere_finito' then 'cantiere già finito'
                            when 'cantiere_non_trovato' then 'nessun cantiere all''indirizzo' else 'visita non possibile' end;

  perform set_config('app.incarico_sistema', '1', true);
  update public.incarichi set
    stato = 'eseguito', eseguito_il = now(), eseguito_da = coalesce(nullif(chi, ''), session_user),
    esito_senza_visita = p_esito, esito_data = p_data, esito_nota = left(nota, 2000),
    esito_il = now(), esito_da = coalesce(nullif(chi, ''), session_user),
    presa_visione_il = coalesce(presa_visione_il, now()), presa_visione_da = coalesce(presa_visione_da, nullif(chi, '')),
    accettato_il = coalesce(accettato_il, now()), accettato_da = coalesce(accettato_da, nullif(chi, ''))
  where id = p_id;
  perform set_config('app.incarico_sistema', '', true);

  -- la pratica dei servizi collegata riceve l'esito nelle note dell'ufficio
  riga := to_char(current_date, 'DD/MM/YYYY') || ' — esito del tecnico senza visita (incarico n° ' || p_id || ', sopralluogo del '
          || to_char(p_data, 'DD/MM/YYYY') || '): ' || etichetta || '. ' || nota;
  update public.s_visite_richieste set note_ufficio = concat_ws(E'\n', note_ufficio, riga), updated_at = now() where incarico_id = p_id;
  update public.s_segnalazioni set note_ufficio = concat_ws(E'\n', note_ufficio, riga), updated_at = now() where incarico_id = p_id;
  update public.s_consulenze set note_ufficio = concat_ws(E'\n', note_ufficio, riga), updated_at = now() where incarico_id = p_id;
  update public.s_conferenze_cantiere set note_ufficio = concat_ws(E'\n', note_ufficio, riga), updated_at = now() where incarico_id = p_id;

  -- (05/12/2026) cantiere già finito su un incarico col cantiere: si propone la chiusura, la conferma il Coordinatore
  if p_esito = 'cantiere_finito' and i.cantiere_id is not null then
    if not exists (select 1 from public.cantieri c where c.cantiere_id = i.cantiere_id and coalesce(c.elimina, 0) = 0) then
      v_proposta := null;
    elsif exists (select 1 from public.cantieri c where c.cantiere_id = i.cantiere_id and c.cantiere_chiuso is true) then
      v_proposta := 'cantiere_chiuso';
    elsif exists (select 1 from public.cantieri_proposte_chiusura p where p.cantiere_id = i.cantiere_id and p.esito is null) then
      v_proposta := 'gia_aperta';
    else
      select max(data_visita) into v_ultima from public.visite where cantiere_id = i.cantiere_id and coalesce(elimina, 0) = 0;
      select nullif(trim(coalesce(tecnico_nome, '') || ' ' || coalesce(tecnico_cognome, '')), '') into v_nome
        from public.tecnici where lower(email) = coalesce(nullif(chi, ''), lower(coalesce(i.tecnico_email, ''))) limit 1;
      insert into public.cantieri_proposte_chiusura (cantiere_id, proposta_da, proposta_nome, motivo, fine_constatata_il, incarico_id)
      values (i.cantiere_id, coalesce(nullif(chi, ''), lower(coalesce(i.tecnico_email, '')), session_user), v_nome,
              'Esito dell''incarico n° ' || p_id || ': cantiere già finito al sopralluogo del ' || to_char(p_data, 'DD/MM/YYYY') || '. ' || nota,
              case when v_ultima is null or p_data >= v_ultima then p_data end, p_id);
      v_proposta := 'nuova';
    end if;
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'esito', p_esito, 'etichetta', etichetta, 'proposta_chiusura', v_proposta);
end $function$;

create or replace function public.incarico_esito_annulla(p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i public.incarichi; chi text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select * into i from public.incarichi where id = p_id for update;
  if not found then raise exception 'Incarico % non trovato', p_id; end if;
  if not (public.is_gestione_incarichi() or (chi <> '' and lower(coalesce(i.tecnico_email, '')) = chi)) then
    raise exception 'Non autorizzato';
  end if;
  if i.esito_senza_visita is null then raise exception 'L''incarico n° % non ha un esito senza visita', p_id; end if;
  if i.stato <> 'eseguito' then raise exception 'L''incarico n° % è già stato chiuso dalla segreteria: chiedi a lei di riaprirlo', p_id; end if;
  if exists (select 1 from public.s_prestazioni p where p.incarico_id = p_id) then
    raise exception 'L''uscita è già stata registrata per il pagamento: l''esito non si ritira più da qui';
  end if;
  perform set_config('app.incarico_sistema', '1', true);
  update public.incarichi set stato = 'aperto', eseguito_il = null, eseguito_da = null,
         esito_senza_visita = null, esito_data = null, esito_nota = null, esito_il = null, esito_da = null
   where id = p_id;
  perform set_config('app.incarico_sistema', '', true);
  -- (05/12/2026) la proposta di chiusura nata da questo esito, se nessuno l'ha ancora decisa, cade con l'esito
  update public.cantieri_proposte_chiusura
     set esito = 'respinta', esito_da = coalesce(nullif(chi, ''), session_user), esito_il = now(),
         esito_note = 'Il tecnico ha ritirato l''esito «cantiere già finito» dell''incarico n° ' || p_id || '.'
   where incarico_id = p_id and esito is null;
  return jsonb_build_object('ok', true, 'id', p_id);
end $function$;

-- ── 2. una regola sola per l'IPC ────────────────────────────────────────────

create or replace function public.fp_regola_giorni(p_acc integer, p_ipc text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  -- (05/12/2026) l'IPC si normalizza come in ciclo_regola: upper(trim())
  select case
    when coalesce(p_acc, 1) <= 1 then case when x.i = 'ALTO' then 3 when x.i in ('MEDIO','BASSO') then 22 end
    when p_acc = 2 then case when x.i = 'ALTO' then 3 when x.i = 'MEDIO' then 22 end
    else case when x.i = 'ALTO' then 3 end
  end
  from (select upper(btrim(coalesce(p_ipc, ''))) as i) x
$function$;

-- ── 3. controlli doppi su cantieri: restano quelli della codifica nazionale ──

alter table public.cantieri drop constraint if exists cantieri_cantiere_durata_check;
alter table public.cantieri drop constraint if exists cantieri_cantiere_tip_ope_check;
