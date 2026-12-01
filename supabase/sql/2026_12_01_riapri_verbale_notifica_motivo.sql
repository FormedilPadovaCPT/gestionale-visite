-- (01/12/2026, regola dell'utente: un avviso al tecnico dice il perché) La notifica «Verbale riaperto» metteva il
-- testo della segreteria in coda alla frase senza dire che cos'era: il 11/11 è arrivata come «…lo trovi fra le bozze da
-- correggere. aperto». Ora il motivo è introdotto da «Da correggere:» e sta fra virgolette. Il resto della funzione è
-- quello del 06/10/2026 (2026_10_06_riapri_verbale.sql).
CREATE OR REPLACE FUNCTION public.riapri_verbale(p_visita_id text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v record;
  chi text := coalesce(auth.jwt() ->> 'email', 'sistema (' || session_user || ')');
  mail_tec text;
begin
  if not (coalesce(public.is_segreteria(), false) or session_user = 'postgres') then
    raise exception 'Riaprire un verbale definitivo spetta alla segreteria';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Scrivi che cosa va corretto: il tecnico lo legge quando riapre la bozza';
  end if;
  select visita_id, nr_verbale, stato, elimina, tecnico_id into v from public.visite where visita_id = p_visita_id for update;
  if not found then raise exception 'Verbale % non trovato', p_visita_id; end if;
  if coalesce(v.elimina, 0) <> 0 then raise exception 'Il verbale % è eliminato', coalesce(v.nr_verbale, p_visita_id); end if;
  if v.stato is distinct from 'definitivo' then
    raise exception 'Il verbale % non è definitivo (è «%»): non c''è niente da riaprire', coalesce(v.nr_verbale, p_visita_id), coalesce(v.stato, '—');
  end if;

  update public.visite set stato = 'bozza' where visita_id = p_visita_id;
  insert into public.visite_riaperture (visita_id, nr_verbale, motivo, riaperto_da)
  values (p_visita_id, v.nr_verbale, btrim(p_motivo), chi);

  -- la notifica al tecnico: se non parte, la riapertura resta valida (il verbale è comunque fra le sue bozze)
  begin
    select lower(email) into mail_tec from public.tecnici where tecnico_id = v.tecnico_id;
    if coalesce(mail_tec, '') <> '' then
      perform public.push_accoda(mail_tec, 'verbale_riaperto', 'Verbale riaperto',
        'La segreteria ha riaperto il verbale ' || coalesce(v.nr_verbale, '') || ' e lo trovi fra le bozze. Da correggere: «'
          || case when length(btrim(p_motivo)) > 140 then left(btrim(p_motivo), 139) || '…' else btrim(p_motivo) end || '»',
        './?vista=lista', 'riapertura-' || p_visita_id);
    end if;
  exception when others then raise warning 'riapri_verbale (notifica): %', sqlerrm;
  end;
  return jsonb_build_object('ok', true, 'nr_verbale', v.nr_verbale, 'notifica', coalesce(mail_tec, '') <> '');
end $function$;
