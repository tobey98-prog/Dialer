-- Gjenoppringing: forsøk spres utover dagen, selgeren ser hvem som venter, og
-- en telefonsvarer teller ikke som svar.

-- Tidligste tidspunkt for neste forsøk. Settes når et forsøk ender uten svar.
-- Er feltet tomt, gjelder vanlig hviletid fra siste forsøk.
alter table kandidater add column neste_tidligst timestamptz;

alter table kunder add column spre_forsok boolean not null default true;
-- Adresse dialeren spør om ledige møtetider. Tom betyr at alle tider i ringetiden vises.
alter table kunder add column tider_url text;

create or replace function hent_neste_kandidat(p_kunde uuid, p_bruker uuid, p_ringeliste uuid)
returns setof kandidater
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_maks smallint;
  v_hvile integer;
begin
  select maks_forsok, hvile_minutter into v_maks, v_hvile from kunder where id = p_kunde;

  -- En selger har bare en kandidat om gangen. Slipp eventuelle gamle låser.
  update kandidater
     set status = 'ko', laast_av = null, laast_tid = null, oppdatert = now()
   where kunde_id = p_kunde and laast_av = p_bruker and status = 'laast';

  select k.id into v_id
    from kandidater k
   where k.kunde_id = p_kunde
     and k.ringeliste_id = p_ringeliste
     and (
           (k.status = 'ko' and k.antall_forsok < v_maks
            and coalesce(k.neste_tidligst, k.siste_forsok + make_interval(mins => v_hvile), '-infinity') <= now())
        or (k.status = 'ring_tilbake' and k.ring_tilbake_tid <= now())
        or (k.status = 'laast' and k.laast_tid < now() - interval '30 minutes')
     )
     and not k.reservert
     and (
           upper(coalesce(k.organisasjonsform, '')) not in ('ENK', 'PRIVAT')
        or k.reservasjon_sjekket is not null
     )
     and not exists (
           select 1 from sperreliste s
            where s.kunde_id = k.kunde_id and s.telefon = k.telefon
     )
   order by (k.status = 'ring_tilbake') desc, k.prioritet desc, k.siste_forsok nulls first, k.opprettet
   limit 1
   for update of k skip locked;

  if v_id is null then
    return;
  end if;

  return query
    update kandidater
       set status = 'laast', laast_av = p_bruker, laast_tid = now(), oppdatert = now()
     where id = v_id
    returning *;
end;
$$;

create or replace function ko_oversikt(p_kunde uuid, p_ringeliste uuid, p_antall integer default 8)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with regler as (
    select maks_forsok, hvile_minutter from kunder where id = p_kunde
  ), lov as (
    -- Kandidater som ikke er stoppet av sperreliste eller Reservasjonsregisteret
    select k.*,
           case when k.status = 'ring_tilbake' then k.ring_tilbake_tid
                else coalesce(k.neste_tidligst, k.siste_forsok + make_interval(mins => r.hvile_minutter), '-infinity') end as klar_tid
      from kandidater k, regler r
     where k.kunde_id = p_kunde
       and k.ringeliste_id = p_ringeliste
       and not k.reservert
       and (upper(coalesce(k.organisasjonsform, '')) not in ('ENK', 'PRIVAT') or k.reservasjon_sjekket is not null)
       and not exists (select 1 from sperreliste s where s.kunde_id = k.kunde_id and s.telefon = k.telefon)
       and (k.status = 'ring_tilbake' or (k.status = 'ko' and k.antall_forsok < r.maks_forsok))
  ), klare as (
    select * from lov where klar_tid <= now()
  ), venter as (
    select * from lov where klar_tid > now()
  )
  select jsonb_build_object(
    'klare', (select count(*) from klare),
    'venter', (select count(*) from venter),
    'kommende', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'navn', x.navn, 'firma', x.firma, 'telefon', x.telefon,
               'antallForsok', x.antall_forsok, 'ringTilbake', x.status = 'ring_tilbake') order by x.nr)
        from (
          select k.*, row_number() over (
                   order by (k.status = 'ring_tilbake') desc, k.prioritet desc, k.siste_forsok nulls first, k.opprettet) as nr
            from klare k
           limit p_antall
        ) x), '[]'::jsonb),
    'tilbakeringinger', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'navn', v.navn, 'firma', v.firma, 'tid', v.ring_tilbake_tid) order by v.ring_tilbake_tid)
        from (select * from venter where status = 'ring_tilbake' order by ring_tilbake_tid limit 5) v), '[]'::jsonb),
    'ventende', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'navn', v.navn, 'firma', v.firma, 'tid', v.klar_tid,
               'avtalt', v.status = 'ring_tilbake', 'antallForsok', v.antall_forsok) order by v.klar_tid)
        from (select * from venter order by klar_tid limit 8) v), '[]'::jsonb)
  );
$$;

-- Et forsøk selgeren har merket som ikke svar, teller ikke som svar selv om
-- en telefonsvarer tok samtalen.
create or replace function statistikk_per_selger(p_kunde uuid, p_fra date, p_til date, p_tidssone text default 'Europe/Oslo')
returns table (dag date, bruker_id uuid, navn text, samtaler bigint, svar bigint, moter bigint, ringetid_sekunder bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with s as (
    select (sa.startet at time zone p_tidssone)::date as dag, sa.bruker_id,
           count(*) as samtaler,
           count(*) filter (
             where sa.besvart is not null
               and not exists (select 1 from utfall u where u.samtale_id = sa.id and u.utfall = 'ikke_svar')
           ) as svar,
           coalesce(sum(sa.varighet_sekunder), 0) as ringetid_sekunder
      from samtaler sa
     where sa.kunde_id = p_kunde and sa.retning = 'utgaende'
       and (sa.startet at time zone p_tidssone)::date between p_fra and p_til
     group by 1, 2
  ), m as (
    select (opprettet at time zone p_tidssone)::date as dag, bruker_id, count(*) as moter
      from utfall
     where kunde_id = p_kunde and utfall = 'mote_booket'
       and (opprettet at time zone p_tidssone)::date between p_fra and p_til
     group by 1, 2
  )
  select coalesce(s.dag, m.dag), coalesce(s.bruker_id, m.bruker_id), b.navn,
         coalesce(s.samtaler, 0), coalesce(s.svar, 0), coalesce(m.moter, 0),
         coalesce(s.ringetid_sekunder, 0)::bigint
    from s
    full join m on m.dag = s.dag and m.bruker_id is not distinct from s.bruker_id
    left join brukere b on b.id = coalesce(s.bruker_id, m.bruker_id)
   order by 1 desc, 3;
$$;
