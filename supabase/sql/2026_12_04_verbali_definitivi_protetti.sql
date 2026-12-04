-- 04/12/2026, punto B8 del controllo di coerenza (approvato dall'utente).
-- Un verbale definitivo si cambia solo con la riapertura della segreteria (riapri_verbale, vq_segnala) o dalle
-- funzioni del server che lo prevedono (rettifiche, cicli, correzione indirizzi, chiusura cantiere, unioni...);
-- e un verbale lo modifica solo il suo tecnico, il secondo tecnico, la segreteria e il Coordinatore.
-- Nell'interfaccia era già così (index.html, saveVisita e softDeleteVisita: solo la segreteria tocca un
-- definitivo), ma nel database no: la policy auth_update_visite ammetteva tutto il personale, e
-- salva_figli_verbale cancellava e riscriveva check-list, lavorazioni e imprese di qualunque verbale leggibile.
--
-- COME DISTINGUE: le protezioni valgono solo per le scritture fatte DIRETTAMENTE da chi è collegato
-- (current_user = 'authenticated': chiamate da pagina e funzioni SECURITY INVOKER come salva_figli_verbale e
-- calcola_ipc). Le funzioni SECURITY DEFINER del server girano come proprietario e hanno i loro controlli;
-- le funzioni Edge girano come service_role. Le une e le altre passano.
--
-- MISURA PRIMA (registro visite_audit, dal 01/10/2026): sui definitivi i tecnici hanno scritto solo da
-- funzioni del server (cicli, «Ha più lotti», correzione indirizzi, chiusura cantiere) e, il 1°-5 ottobre,
-- risalvando dalla maschera prima del blocco del 06/10; nessun tecnico ha mai scritto il verbale di un collega.

-- ── 1. il verbale definitivo ─────────────────────────────────────────────────────────────────────────────
create or replace function public.tg_visite_definitivo_protetto()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  -- funzioni del server (SECURITY DEFINER) e funzioni Edge: hanno i loro controlli
  if current_user <> 'authenticated' then return coalesce(new, old); end if;
  if old.stato is distinct from 'definitivo' then return coalesce(new, old); end if;
  if public.is_segreteria() then return coalesce(new, old); end if;
  -- un salvataggio che non cambia niente passa (tipo_accesso_naz è calcolata: nel BEFORE la NEW è vuota)
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at' - 'tipo_accesso_naz') = (to_jsonb(old) - 'updated_at' - 'tipo_accesso_naz') then return new; end if;
  raise exception 'Il verbale % è definitivo e non si modifica più. Se va corretto, lo riapre la segreteria.', coalesce(old.nr_verbale, old.visita_id)
    using errcode = '42501';
end $function$;
comment on function public.tg_visite_definitivo_protetto() is
  'Un definitivo non si scrive direttamente se non dalla segreteria; le funzioni del server passano (04/12/2026, punto B8).';
revoke execute on function public.tg_visite_definitivo_protetto() from public, anon, authenticated;

drop trigger if exists trg_visite_0_definitivo on public.visite;
create trigger trg_visite_0_definitivo before update or delete on public.visite
  for each row execute function public.tg_visite_definitivo_protetto();

-- ── 2. chi modifica un verbale ───────────────────────────────────────────────────────────────────────────
drop policy if exists visite_modifica_solo_propri on public.visite;
create policy visite_modifica_solo_propri on public.visite as restrictive for update to authenticated
  using (tecnico_id = (select public.mio_tecnico_id()) or tecnico2_id = (select public.mio_tecnico_id())
         or (select public.is_segreteria()) or (select public.is_coordinatore()))
  with check (tecnico_id = (select public.mio_tecnico_id()) or tecnico2_id = (select public.mio_tecnico_id())
         or (select public.is_segreteria()) or (select public.is_coordinatore()));

-- ── 3. check-list, lavorazioni e imprese del verbale ─────────────────────────────────────────────────────
create or replace function public.tg_figli_verbale_protetti()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_id text := coalesce(new.visita_id, old.visita_id);
  v record;
  me text;
begin
  if current_user <> 'authenticated' then return coalesce(new, old); end if;
  if public.is_segreteria() then return coalesce(new, old); end if;
  select stato, nr_verbale, tecnico_id, tecnico2_id into v from public.visite where visita_id = v_id;
  if not found then
    raise exception 'Verbale % non trovato, oppure non visibile a chi lo salva.', v_id using errcode = 'P0002';
  end if;
  if v.stato = 'definitivo' then
    raise exception 'Il verbale % è definitivo: check-list, lavorazioni e imprese non si modificano più. Se va corretto, lo riapre la segreteria.', coalesce(v.nr_verbale, v_id)
      using errcode = '42501';
  end if;
  me := public.mio_tecnico_id()::text;
  -- coalesce: senza secondo tecnico il confronto dà NULL, e «if not NULL» non scatta (visto nella prova del 04/12)
  if not coalesce(me is not null and (v.tecnico_id::text = me or v.tecnico2_id::text = me), false) and not public.is_coordinatore() then
    raise exception 'Il verbale % non è tuo: lo modificano solo il suo tecnico, il secondo tecnico, la segreteria e il Coordinatore.', coalesce(v.nr_verbale, v_id)
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $function$;
comment on function public.tg_figli_verbale_protetti() is
  'Righe di un verbale: non su un definitivo e solo dal suo tecnico, dal secondo, dalla segreteria e dal Coordinatore (04/12/2026, punto B8).';
revoke execute on function public.tg_figli_verbale_protetti() from public, anon, authenticated;

drop trigger if exists trg_0_figli_protetti on public.visite_checklist;
create trigger trg_0_figli_protetti before insert or update or delete on public.visite_checklist
  for each row execute function public.tg_figli_verbale_protetti();
drop trigger if exists trg_0_figli_protetti on public.visite_lavorazioni;
create trigger trg_0_figli_protetti before insert or update or delete on public.visite_lavorazioni
  for each row execute function public.tg_figli_verbale_protetti();
drop trigger if exists trg_0_figli_protetti on public.visite_imprese_presenti;
create trigger trg_0_figli_protetti before insert or update or delete on public.visite_imprese_presenti
  for each row execute function public.tg_figli_verbale_protetti();
