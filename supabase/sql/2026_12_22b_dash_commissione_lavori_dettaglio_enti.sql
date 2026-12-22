-- 22/12/2026 — Statistiche «Per la Commissione»: lavori distinti e dettaglio per ente
-- (chiesti dalla segreteria dopo la riunione del Vicepresidente col Coordinatore).
-- dash_commissione_calcolo restituisce in piu':
--   lavori           = opere distinte per fascia di importo e committente (i lotti della stessa opera contano una volta);
--   enti.lavori      = lavori distinti dell'ente;
--   enti.dettaglio   = cantieri dell'ente per fascia di importo e tipo di opera.
-- Le voci doppie del tram e di Italgas escono sotto un nome solo. Tutto il resto e' identico alla versione
-- di stamattina (2026_12_22_dash_commissione_importi_enti.sql). Permessi invariati.
--
-- cantieri_opera: a quale opera appartiene una scheda, quando non lo dicono ne' il codice CNCE ne' il lotto.
-- Serve SOLO alle statistiche: non tocca schede, incarichi e verbali. Un lotto eredita l'opera del cantiere d'origine.
create table if not exists public.cantieri_opera (
  cantiere_id text primary key references public.cantieri(cantiere_id) on update cascade on delete cascade,
  opera       text not null,
  ente        text,
  nota        text,
  creato_il   timestamptz not null default now()
);
comment on table public.cantieri_opera is 'Opera a cui appartiene una scheda di cantiere, solo per contare i lavori distinti nelle statistiche per la Commissione. La legge dash_commissione_calcolo, dall''app non si legge ne'' si scrive.';
alter table public.cantieri_opera enable row level security;
revoke all on public.cantieri_opera from public, anon, authenticated;

-- le tre tratte del tram di Padova
insert into public.cantieri_opera (cantiere_id, opera, ente, nota)
select ca.cantiere_id,
       case when ca.cantiere_cnce = 'CNCEC9012613105' then 'Tram di Padova, SIR2 est'
            when ca.nodo_id ~ 'H19F18000260005' then 'Tram di Padova, Voltabarozzo'
            else 'Tram di Padova, SIR2 ovest' end,
       'APS Holding e Comune di Padova (tram)',
       case when ca.cantiere_id in ('CNCEC9012893363', 'CNCEC9010574945')
            then 'Scheda di un committente privato con la sola visita del tram (verbali 0628 e 0757 del 2025-26): se la visita passa alla scheda giusta, togliere questa riga' end
from public.cantieri ca left join public.committenti co on co.committente_id = ca.cantiere_committente_id
where ca.elimina is distinct from 1
  and (ca.cantiere_cnce = 'CNCEC9012613105'
       or ca.nodo_id ~ 'H19F18000260005'
       or (co.committente_nome ~* 'aps holding' and ca.nodo_id ~* 'ICM')
       or ca.cantiere_id in ('1818', '2e7c7fd0-fc18-4b70-9b27-82dd01f4ac19', 'f2e08053-d35a-4a89-a80e-7b34c6e4d6ee',
                             '48e8af3b-a45e-47b1-9207-8f0230716e58', 'CNCEC9012893363', 'CNCEC9010574945'))
on conflict (cantiere_id) do nothing;

create or replace function public.dash_commissione_calcolo(p_da date default null::date, p_a date default null::date)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with vis as materialized (select public.solo_proprie() s, public.mio_tecnico_id() me, public.cantieri_extra_miei() cx),
  v0 as materialized (
    select v.visita_id, v.cantiere_id, v.tipo_accesso,
           coalesce(v.ipc in ('MEDIO','ALTO'), false) as rischio
    from visite v cross join vis
    where (select public.is_personale()) and v.elimina is distinct from 1
      and (not vis.s or v.tecnico_id = vis.me or v.tecnico2_id = vis.me or v.cantiere_id = any(vis.cx))
      and (p_da is null or v.data_visita >= p_da) and (p_a is null or v.data_visita <= p_a)
  ),
  ck as materialized (
    select c.visita_id, bool_or(c.valore in ('NC-','NC+')) nc, bool_or(c.valore = 'NC+') ncg
    from visite_checklist c join v0 using (visita_id) group by c.visita_id
  ),
  pr as materialized (
    select distinct on (p.visita_id) p.visita_id, p.impresa_id, p.ruolo
    from visite_imprese_presenti p join v0 using (visita_id)
    where p.is_principale order by p.visita_id, p.ordine nulls last, p.id
  ),
  b as materialized (
    select v0.*, coalesce(ck.nc, false) nc, coalesce(ck.ncg, false) ncg,
           v0.tipo_accesso in (2, 8, 11) as serv,
           case co.committente_tipo::text when '1' then 'pubblico' when '2' then 'privato' else 'non_indicato' end as ct,
           pr.impresa_id, coalesce(nullif(trim(pr.ruolo), ''), 'non indicato') ruolo,
           exists (select 1 from visite_imprese_presenti s where s.visita_id = v0.visita_id and s.ruolo = 'subappaltatrice') as con_sub,
           coalesce(ci.cod_attuale, ci.cod, ca.cantiere_comune_cod) as comune_cod,
           ci.prov, coalesce(ci.nome, ca.comune_nome) as comune_nome
    from v0
    left join ck using (visita_id)
    left join pr using (visita_id)
    left join cantieri ca on ca.cantiere_id = v0.cantiere_id
    left join committenti co on co.committente_id = ca.cantiere_committente_id
    left join comuni_istat ci on ci.cod = ca.cantiere_comune_cod
  ),
  -- 22/12/2026: un rigo per cantiere (ogni lotto e' un cantiere), coi dati della SUA scheda
  -- lavoro = l'opera a cui il lotto appartiene: elenco cantieri_opera, poi codice CNCE, poi cantiere d'origine del lotto
  cn as materialized (
    select b.cantiere_id,
           coalesce('opera:' || op.opera, nullif(trim(ca.cantiere_cnce), ''), nullif(trim(og.cantiere_cnce), ''), ca.lotto_di, b.cantiere_id) lavoro, b.ct, ca.cantiere_importo::int imp, ca.cantiere_tip_ope::int ope, count(*) visite,
           case when b.ct <> 'pubblico' then null
                when op.ente is not null then op.ente
                when co.committente_nome ~* '^italgas' then 'ITALGAS RETI SPA'
                -- scheda con codice fiscale o partita IVA: il nome e' quello dell'ente
                when co.committente_id ~ '^[0-9]{11}$' then co.committente_nome
                when co.committente_nome ~* 'aps holding' then co.committente_nome
                -- scheda nata da un verbale: solo se comincia come un ente, senza il referente che segue
                when co.committente_nome ~* '^(comun[ei]|citt|provincia|regione|minister|azienda|ulss|universit|consorzio|unione|federazione|direzione|comando|conservatorio|craup|ater|etra|veneto (acque|strade))'
                  then regexp_replace(regexp_replace(co.committente_nome, '\s+[-\u2013\u2014]\s+.*$', ''), '\s+(\(PD\).*|(RUP|ing|arch|geom|dott)\M.*)$', '', 'i')
                else 'Ente da precisare' end ente
    from b left join cantieri ca on ca.cantiere_id = b.cantiere_id
    left join committenti co on co.committente_id = ca.cantiere_committente_id
    left join cantieri og on og.cantiere_id = ca.lotto_di
    left join lateral (select o.opera, o.ente from cantieri_opera o where o.cantiere_id in (ca.cantiere_id, ca.lotto_di)
                       order by (o.cantiere_id = ca.cantiere_id) desc limit 1) op on true
    where b.cantiere_id is not null
    group by b.cantiere_id, b.ct, ca.cantiere_importo, ca.cantiere_tip_ope, ca.cantiere_cnce, ca.lotto_di, og.cantiere_cnce, op.opera, op.ente, co.committente_id, co.committente_nome
  ),
  -- un lavoro conta una volta: fascia piu' alta fra i suoi lotti, pubblico se lo e' almeno un lotto
  lv as (
    select lavoro, max(imp) imp,
           case when bool_or(ct = 'pubblico') then 'pubblico' when bool_or(ct = 'privato') then 'privato' else 'non_indicato' end ct
    from cn group by lavoro
  ),
  cas as materialized (
    select x.visita_id, x.impresa_id, x.is_principale, x.categoria, x.da_foto, x.alla_data_visita
    from v_visite_cassa x join v0 using (visita_id)
  ),
  bc as (
    select b.*, coalesce(c.categoria, 'non_ceiv') cat, c.da_foto, c.alla_data_visita
    from b left join lateral (select * from cas where cas.visita_id = b.visita_id and cas.impresa_id = b.impresa_id and cas.is_principale limit 1) c on true
  ),
  ar as (
    select bc.*, coalesce(a.area_id, case when bc.prov is distinct from 'PD' then 'fuori' else 'non_assegnato' end) area_id
    from bc left join aree_territorio_comuni a on a.comune_cod = bc.comune_cod
  )
  select jsonb_build_object(
    'visite',   (select count(*) from b),
    'con_nc',   (select count(*) from b where nc),
    'con_ncg',  (select count(*) from b where ncg),
    'rischio',  (select count(*) from b where rischio),
    'cassa_foto', jsonb_build_object(
        'alla_data_visita', (select count(*) from bc where impresa_id is not null and alla_data_visita),
        'stato_attuale',    (select count(*) from bc where impresa_id is not null and da_foto and not alla_data_visita),
        'senza_foto',       (select count(*) from bc where impresa_id is not null and not coalesce(da_foto, false)),
        'senza_principale', (select count(*) from bc where impresa_id is null)),
    'committente', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select ct, serv, count(*) visite, count(*) filter (where nc) nc, count(*) filter (where rischio) rischio
        from b group by ct, serv) x),
    'importi', (select coalesce(jsonb_agg(x order by x.imp, x.ct, x.cantieri desc, x.ope), '[]'::jsonb) from (
        select imp, ct, ope, count(*) cantieri, sum(visite)::int visite from cn group by imp, ct, ope) x),
    -- solo enti pubblici: dei committenti privati non esce mai il nome
    'enti', (select coalesce(jsonb_agg(x order by x.cantieri desc, x.visite desc, x.nome), '[]'::jsonb) from (
        select g.*, (select jsonb_agg(y order by y.imp desc nulls last, y.cantieri desc, y.ope) from (
                  select e.imp, e.ope, count(*) cantieri from cn e where e.ct = 'pubblico' and upper(e.ente) = upper(g.nome) group by e.imp, e.ope) y) dettaglio
        from (select min(ente) nome, count(*) cantieri, count(distinct lavoro) lavori, sum(visite)::int visite
              from cn where ct = 'pubblico' group by upper(ente)) g) x),
    'lavori', (select coalesce(jsonb_agg(x order by x.imp, x.ct), '[]'::jsonb) from (
        select imp, ct, count(*) lavori from lv group by imp, ct) x),
    'ruolo', (select coalesce(jsonb_agg(x order by x.visite desc), '[]'::jsonb) from (
        select ruolo, count(*) visite, count(*) filter (where nc) nc, count(*) filter (where ncg) ncg, count(*) filter (where rischio) rischio
        from b where impresa_id is not null group by ruolo) x),
    'subappalto', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select con_sub, count(*) visite, count(*) filter (where nc) nc from b group by con_sub) x),
    'ceiv', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g, ceiv, count(distinct impresa_id) imprese, count(*) visite from (
          select case when serv then 'servizi' else 'altre' end g, cat in ('attiva','sospesa') ceiv, impresa_id from bc where impresa_id is not null
          union all select 'serie',      cat in ('attiva','sospesa'), impresa_id from bc where impresa_id is not null and tipo_accesso = 8
          union all select 'richiesta',  cat in ('attiva','sospesa'), impresa_id from bc where impresa_id is not null and tipo_accesso = 2
          union all select 'consulenze', cat in ('attiva','sospesa'), impresa_id from bc where impresa_id is not null and tipo_accesso = 11
          union all select 'tutte',      cat in ('attiva','sospesa'), impresa_id from bc where impresa_id is not null
        ) z group by g, ceiv) x),
    'aree', (select coalesce(jsonb_agg(x order by x.ordine), '[]'::jsonb) from (
        select t.area_id, t.nome, t.descrizione, t.ordine,
               (select count(*) from aree_territorio_comuni c where c.area_id = t.area_id) comuni_area,
               count(ar.visita_id) visite, count(distinct ar.cantiere_id) cantieri, count(distinct ar.comune_cod) comuni_toccati,
               count(ar.visita_id) filter (where ar.nc) nc, count(ar.visita_id) filter (where ar.rischio) rischio,
               null::jsonb comuni_nomi
        from aree_territorio t left join ar on ar.area_id = t.area_id
        group by t.area_id, t.nome, t.descrizione, t.ordine
        union all
        select k.area_id, case k.area_id when 'fuori' then 'Fuori provincia' else 'Comune non assegnato a un''area' end, null,
               case k.area_id when 'fuori' then 90 else 91 end, null,
               count(*), count(distinct cantiere_id), count(distinct comune_cod),
               count(*) filter (where nc), count(*) filter (where rischio),
               to_jsonb(array_agg(distinct coalesce(comune_nome, 'comune non indicato')))
        from ar k where k.area_id in ('fuori', 'non_assegnato') group by k.area_id) x),
    'sospese', jsonb_build_object(
        'principali_visite',  (select count(distinct visita_id) from cas where is_principale and categoria = 'sospesa'),
        'principali_imprese', (select count(distinct impresa_id) from cas where is_principale and categoria = 'sospesa'),
        'tutte_visite',       (select count(distinct visita_id) from cas where categoria = 'sospesa'),
        'tutte_imprese',      (select count(distinct impresa_id) from cas where categoria = 'sospesa'))
  );
$function$;
