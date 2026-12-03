-- 2026_12_03 — Promemoria dei ricontrolli del lunedì: ECCEZIONE 14, e il giro passa a pg_cron.
-- (controllo di coerenza del 03/12/2026, approvato dall'utente)
-- Il cron di GitHub («0 6 * * 1») partiva con 8-12 ore di ritardo: 23/11 alle 18:26, 30/11 alle 19:24 (registro
-- promemoria_ricontrolli_giri). Il giro lo fa ora pg_cron come gli altri (promemoria-invii-giro, promemoria-corsi-giro),
-- lunedì alle 05:50 UTC = 06:50 d'inverno, 07:50 d'estate. Il workflow di GitHub resta solo per il lancio a mano.
-- La funzione promemoria-ricontrolli ha verify_jwt=false: basta la chiave del giro, letta da s_config (non nel repo).
-- Un secondo giro nello stesso giorno lo ferma l'indice unico di promemoria_ricontrolli_giri.

insert into public.s_config (chiave, valore, descrizione)
values ('promemoria_ricontrolli_token', encode(extensions.gen_random_bytes(24), 'hex'),
        'Chiave del giro pg_cron promemoria-ricontrolli (scadenze dei rientri, lunedì mattina; eccezione 14)')
on conflict (chiave) do nothing;

select cron.schedule('promemoria-ricontrolli-giro', '50 5 * * 1', $cron$
do $body$
declare r record; tok text;
begin
  select valore into tok from public.s_config where chiave = 'promemoria_ricontrolli_token';
  if coalesce(tok, '') = '' then
    raise exception 'promemoria-ricontrolli-giro: manca s_config.promemoria_ricontrolli_token';
  end if;
  -- a meta' minuto: nei primi secondi del minuto PostgREST risponde 504 (13/09/2026)
  commit;
  perform pg_sleep(20);
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '240000');
  select * into r from http((
    'POST',
    'https://utdantrfugnmqsuujxbe.supabase.co/functions/v1/promemoria-ricontrolli',
    array[http_header('X-Promemoria-Ricontrolli', tok)],
    'application/json', '{}')::http_request);
  if r.status <> 200 then
    raise exception 'promemoria-ricontrolli-giro: HTTP % %', r.status, left(r.content, 300);
  end if;
end
$body$;
$cron$);
