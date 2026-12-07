-- Selgeren kan velge en gruppe i køen, for eksempel en bransje. Gruppen er et felt i kandidatens data.
drop function if exists hent_neste_kandidat(uuid, uuid, uuid);
drop function if exists ko_oversikt(uuid, uuid, integer);

create or replace function hent_neste_kandidat(p_kunde uuid, p_bruker uuid, p_ringeliste uuid, p_felt text default null, p_gruppe text default null)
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
     -- Selgeren kan jobbe i en gruppe om gangen, for eksempel en bransje.
     -- Avtalte tilbakeringinger kommer uansett, så de aldri blir liggende.
     and (p_gruppe is null or k.status = 'ring_tilbake' or coalesce(k.data->>p_felt, '') = p_gruppe)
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

create or replace function ko_oversikt(p_kunde uuid, p_ringeliste uuid, p_antall integer default 8, p_felt text default null, p_gruppe text default null)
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
  ), valgt as (
    select * from lov l where p_gruppe is null or l.status = 'ring_tilbake' or coalesce(l.data->>p_felt, '') = p_gruppe
  ), klare as (
    select * from valgt where klar_tid <= now()
  ), venter as (
    select * from valgt where klar_tid > now()
  )
  select jsonb_build_object(
    'grupper', case when p_felt is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('navn', g.navn, 'klare', g.klare) order by (g.navn = ''), g.klare desc, g.navn)
        from (select coalesce(l.data->>p_felt, '') as navn, count(*) filter (where l.klar_tid <= now()) as klare
                from lov l group by 1) g), '[]'::jsonb) end,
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

revoke execute on function hent_neste_kandidat(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function hent_neste_kandidat(uuid, uuid, uuid, text, text) to service_role;
revoke execute on function ko_oversikt(uuid, uuid, integer, text, text) from public, anon, authenticated;
grant execute on function ko_oversikt(uuid, uuid, integer, text, text) to service_role;
