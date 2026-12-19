-- Consulenze e quesiti: lo STORICO nel gestionale (19/12/2026, chiesto dall'utente).
--
-- Le consulenze e i quesiti fatti prima del rapporto del gestionale (incarichi
-- importati da Access dal 2013, e la consulenza Vittadello del 18/12/2026 mandata
-- per mail col Prot_26-27_0260) si ricostruiscono come rapporti in stato
-- «storico»:
--   - SENZA numero di consulenza: quel numero sta sul PDF che il gestionale
--     produce, e questi documenti non l'hanno mai avuto. Darglielo dopo vorrebbe
--     dire inventare un numero (la regola del vault: il numero non si sceglie a mano);
--   - in SOLA LETTURA per tutti: si correggono solo da qui, con un giro di sistema;
--   - con la FONTE scritta (storico_fonte) e i documenti del vault che ne parlano
--     (storico_documenti, percorsi relativi alla radice del vault);
--   - contano nelle statistiche delle consulenze come i definitivi.
-- I campi che lo storico non documenta restano vuoti: niente orari, niente durata,
-- niente persone o argomenti dedotti.

alter table public.consulenze_rapporti drop constraint if exists consulenze_rapporti_stato_check;
alter table public.consulenze_rapporti add constraint consulenze_rapporti_stato_check
  check (stato in ('bozza', 'definitivo', 'riaperto', 'storico'));

alter table public.consulenze_rapporti drop constraint if exists consulenze_rapporti_numero_coerente;
alter table public.consulenze_rapporti add constraint consulenze_rapporti_numero_coerente
  check (stato in ('bozza', 'storico') or (numero is not null and esercizio is not null));
alter table public.consulenze_rapporti drop constraint if exists consulenze_rapporti_storico_senza_numero;
alter table public.consulenze_rapporti add constraint consulenze_rapporti_storico_senza_numero
  check (stato <> 'storico' or numero is null);

alter table public.consulenze_rapporti
  add column if not exists storico_fonte text,
  add column if not exists storico_documenti text[] not null default '{}';
comment on column public.consulenze_rapporti.storico_fonte is
  'Solo per stato storico: da dove viene il rapporto (incarico Access, mail protocollata…).';
comment on column public.consulenze_rapporti.storico_documenti is
  'Solo per stato storico: i documenti del vault che ne parlano, percorso dalla radice.';

/* la guardia: lo storico, come il definitivo, non lo modifica nessuno dall'app */
create or replace function public.tg_consulenze_rapporti_guard()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare sistema boolean := coalesce(current_setting('app.consulenza_sistema', true), '') = '1'
                           or current_user in ('service_role', 'postgres', 'supabase_admin');
begin
  if tg_op = 'UPDATE' and not sistema then
    if old.stato = 'definitivo' then
      raise exception 'Il rapporto di consulenza n. %/% è definitivo: non si modifica (la segreteria lo può riaprire)', old.numero, old.esercizio;
    end if;
    if old.stato = 'storico' then
      raise exception 'È un rapporto ricostruito dallo storico: non si modifica dall''app';
    end if;
    if new.stato is distinct from old.stato or new.numero is distinct from old.numero
       or new.esercizio is distinct from old.esercizio or new.versione is distinct from old.versione
       or new.riaperto_il is distinct from old.riaperto_il or new.riaperto_da is distinct from old.riaperto_da
       or new.motivo_riapertura is distinct from old.motivo_riapertura
       or new.inviato_il is distinct from old.inviato_il or new.pdf_drive_id is distinct from old.pdf_drive_id
       or new.allegati_cartella_id is distinct from old.allegati_cartella_id
       or new.storico_fonte is distinct from old.storico_fonte or new.storico_documenti is distinct from old.storico_documenti then
      raise exception 'Stato, numero, riapertura e invio del rapporto li scrivono solo «Definitivo e invia» e «Riapri»';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $function$;

/* le statistiche contano anche lo storico, e dicono quanti sono */
create or replace function public.dash_consulenze(p_da date default null, p_a date default null)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare res jsonb;
begin
  if not (public.is_personale() or public.is_viewer()) then return null; end if;
  with r as (
    select cr.* from public.consulenze_rapporti cr
     where cr.stato in ('definitivo', 'storico') and (p_da is null or cr.data >= p_da) and (p_a is null or cr.data <= p_a)
  ), ce as (
    select distinct impresa_id from public.ceiv_aggancio() where stato in ('Attiva', 'Sospesa')
  ), arg as (
    select a->>'codice' codice, count(*) n from r, jsonb_array_elements(r.argomenti) a group by 1
  )
  select jsonb_build_object(
    'totale', (select count(*) from r),
    'storici', (select count(*) from r where stato = 'storico'),
    'storici_senza_argomento', (select count(*) from r where stato = 'storico' and jsonb_array_length(argomenti) = 0),
    'incontri', (select count(*) from r where tipo = 'incontro'),
    'quesiti', (select count(*) from r where tipo = 'quesito'),
    'minuti_incontro', (select coalesce(sum(durata_min), 0) from r where tipo = 'incontro'),
    'incontri_senza_durata', (select count(*) from r where tipo = 'incontro' and durata_min is null),
    'con_impresa', (select count(*) from r where impresa_id is not null),
    'ceiv', (select count(*) from r where impresa_id in (select impresa_id from ce)),
    'seguito_formazione', (select count(*) from r where (seguito->>'formazione')::boolean),
    'seguito_sopralluogo', (select count(*) from r where (seguito->>'sopralluogo')::boolean),
    'seguito_incontro', (select count(*) from r where (seguito->>'incontro')::boolean),
    'dal', (select min(data) from public.consulenze_rapporti where stato in ('definitivo', 'storico')),
    'dal_gestionale', (select min(data) from public.consulenze_rapporti where stato = 'definitivo'),
    'per_argomento', coalesce((select jsonb_agg(jsonb_build_object('codice', arg.codice, 'descrizione', coalesce(v.descrizione, arg.codice), 'n', arg.n) order by arg.n desc, v.ordine)
                                 from arg left join public.consulenze_voci v on v.gruppo = 'argomento' and v.codice = arg.codice), '[]'::jsonb),
    'per_luogo', coalesce((select jsonb_object_agg(coalesce(luogo, modo_risposta, 'non indicato'), n) from (select luogo, modo_risposta, count(*) n from r group by 1, 2) x), '{}'::jsonb)
  ) into res;
  return res;
end $function$;
