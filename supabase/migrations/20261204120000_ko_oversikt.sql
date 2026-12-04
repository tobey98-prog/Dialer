-- Oversikt over køen for en ringeliste, til ringesiden: hvor mange som kan
-- ringes nå, hvor mange som venter (hviletid eller avtalt tilbakeringing), og
-- de neste kandidatene i samme rekkefølge som hent_neste_kandidat gir dem ut.
create function ko_oversikt(p_kunde uuid, p_ringeliste uuid, p_antall integer default 8)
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
    select k.*
      from kandidater k
     where k.kunde_id = p_kunde
       and k.ringeliste_id = p_ringeliste
       and not k.reservert
       and (upper(coalesce(k.organisasjonsform, '')) not in ('ENK', 'PRIVAT') or k.reservasjon_sjekket is not null)
       and not exists (select 1 from sperreliste s where s.kunde_id = k.kunde_id and s.telefon = k.telefon)
  ), klare as (
    select l.*
      from lov l, regler r
     where (l.status = 'ko' and l.antall_forsok < r.maks_forsok
            and (l.siste_forsok is null or l.siste_forsok < now() - make_interval(mins => r.hvile_minutter)))
        or (l.status = 'ring_tilbake' and l.ring_tilbake_tid <= now())
  ), venter as (
    select l.*
      from lov l, regler r
     where (l.status = 'ko' and l.antall_forsok < r.maks_forsok
            and l.siste_forsok >= now() - make_interval(mins => r.hvile_minutter))
        or (l.status = 'ring_tilbake' and l.ring_tilbake_tid > now())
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
        from (select * from venter where status = 'ring_tilbake' order by ring_tilbake_tid limit 5) v), '[]'::jsonb)
  );
$$;

revoke execute on function ko_oversikt(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function ko_oversikt(uuid, uuid, integer) to service_role;
