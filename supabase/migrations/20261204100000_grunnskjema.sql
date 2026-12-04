-- Grunnskjema for 404AI Dialer, fase 1.
-- All tilgang går via serveren (service role). RLS er slått på uten policyer,
-- slik at ingenting kan leses direkte fra nettleseren.

create extension if not exists pgcrypto;

create type bruker_rolle as enum ('selger', 'admin');
create type nummer_type as enum ('utgaende', 'ppl');
create type kandidat_status as enum ('ko', 'laast', 'ring_tilbake', 'ferdig', 'sperret');
create type samtale_retning as enum ('utgaende', 'innkommende');
create type samtale_status as enum ('startet', 'ringer', 'besvart', 'opptatt', 'ikke_svar', 'feilet', 'avsluttet');
create type utfall_type as enum ('snakket_med', 'mote_booket', 'ring_tilbake', 'ikke_svar', 'nei_takk', 'feil_nummer');

-- Kunder (tenants)
create table kunder (
  id uuid primary key default gen_random_uuid(),
  navn text not null,
  tidssone text not null default 'Europe/Oslo',
  -- Ringetider. Standard følger markedsføringsloven: virkedager 09 til 21,
  -- ikke lørdager, søndager eller helligdager.
  ringetid_fra time not null default '09:00',
  ringetid_til time not null default '21:00',
  ringedager smallint[] not null default '{1,2,3,4,5}', -- 1 = mandag, 7 = søndag
  opptak_standard boolean not null default false,
  maks_forsok smallint not null default 5,
  hvile_minutter integer not null default 120, -- minste tid mellom to forsøk på samme kandidat
  webhook_url text,
  webhook_hemmelighet text,
  opprettet timestamptz not null default now()
);

-- Brukere. id er den samme som i auth.users.
create table brukere (
  id uuid primary key references auth.users (id) on delete cascade,
  kunde_id uuid not null references kunder (id) on delete cascade,
  navn text not null,
  epost text not null,
  rolle bruker_rolle not null default 'selger',
  aktiv boolean not null default true,
  opprettet timestamptz not null default now()
);
create index on brukere (kunde_id);

-- API-nøkler. Selve nøkkelen lagres aldri, bare en SHA-256-hash.
create table api_nokler (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  navn text not null,
  prefiks text not null,
  nokkel_hash text not null unique,
  sist_brukt timestamptz,
  tilbakekalt timestamptz,
  opprettet timestamptz not null default now()
);

-- Numre: avsendernumre og innkommende (PPL) numre.
create table numre (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  nummer text not null check (nummer ~ '^\+[1-9][0-9]{6,14}$'),
  etikett text,
  type nummer_type not null default 'utgaende',
  standard boolean not null default false,
  aktiv boolean not null default true,
  opprettet timestamptz not null default now(),
  unique (kunde_id, nummer)
);
create unique index numre_en_standard_per_kunde on numre (kunde_id) where standard and aktiv;

-- Ringelister (kampanjer)
create table ringelister (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  navn text not null,
  ekstern_id text,
  nummer_id uuid references numre (id) on delete set null, -- avsendernummer for listen
  opptak boolean, -- null = bruk kundens standard
  aktiv boolean not null default true,
  opprettet timestamptz not null default now(),
  unique (kunde_id, ekstern_id)
);

-- Kandidater: de som skal ringes.
create table kandidater (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  ringeliste_id uuid not null references ringelister (id) on delete cascade,
  ekstern_id text not null, -- id-en i CRM-en
  navn text,
  firma text,
  telefon text not null check (telefon ~ '^\+[1-9][0-9]{6,14}$'),
  orgnr text,
  organisasjonsform text, -- AS, ENK osv. PRIVAT for privatpersoner.
  reservasjon_sjekket timestamptz, -- når kandidaten sist ble sjekket mot Reservasjonsregisteret
  reservert boolean not null default false,
  status kandidat_status not null default 'ko',
  prioritet integer not null default 0,
  laast_av uuid references brukere (id) on delete set null,
  laast_tid timestamptz,
  ring_tilbake_tid timestamptz,
  antall_forsok smallint not null default 0,
  siste_forsok timestamptz,
  siste_utfall utfall_type,
  data jsonb not null default '{}',
  opprettet timestamptz not null default now(),
  oppdatert timestamptz not null default now(),
  unique (kunde_id, ekstern_id)
);
create index kandidater_ko on kandidater (ringeliste_id, status, prioritet desc, opprettet);
create index kandidater_telefon on kandidater (kunde_id, telefon);

-- Samtaler
create table samtaler (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  kandidat_id uuid references kandidater (id) on delete set null,
  bruker_id uuid references brukere (id) on delete set null,
  retning samtale_retning not null default 'utgaende',
  fra text not null,
  til text not null,
  leverandor text not null,
  leverandor_samtale_id text not null,
  status samtale_status not null default 'startet',
  startet timestamptz not null default now(),
  besvart timestamptz,
  avsluttet timestamptz,
  varighet_sekunder integer,
  opptak boolean not null default false,
  opptak_url text,
  unique (leverandor, leverandor_samtale_id)
);
create index on samtaler (kandidat_id);
create index on samtaler (kunde_id, bruker_id, startet);

-- Utfall registrert av selgeren
create table utfall (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  kandidat_id uuid not null references kandidater (id) on delete cascade,
  samtale_id uuid references samtaler (id) on delete set null,
  bruker_id uuid references brukere (id) on delete set null,
  utfall utfall_type not null,
  notat text,
  ring_tilbake_tid timestamptz,
  mote_tid timestamptz,
  opprettet timestamptz not null default now()
);
create index on utfall (kandidat_id);
create index on utfall (kunde_id, bruker_id, opprettet);

-- Sperreliste: numre som aldri skal ringes for denne kunden.
create table sperreliste (
  kunde_id uuid not null references kunder (id) on delete cascade,
  telefon text not null check (telefon ~ '^\+[1-9][0-9]{6,14}$'),
  grunn text,
  opprettet timestamptz not null default now(),
  primary key (kunde_id, telefon)
);

-- Logg over webhooks sendt til kundens system
create table webhook_leveranser (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid not null references kunder (id) on delete cascade,
  hendelse text not null,
  innhold jsonb not null,
  levert boolean not null default false,
  forsok smallint not null default 0,
  svar_kode integer,
  feil text,
  opprettet timestamptz not null default now(),
  sist_forsok timestamptz
);
create index on webhook_leveranser (kunde_id, levert, opprettet);

alter table kunder enable row level security;
alter table brukere enable row level security;
alter table api_nokler enable row level security;
alter table numre enable row level security;
alter table ringelister enable row level security;
alter table kandidater enable row level security;
alter table samtaler enable row level security;
alter table utfall enable row level security;
alter table sperreliste enable row level security;
alter table webhook_leveranser enable row level security;

-- Henter og låser neste kandidat i køen for en selger. Ringetider og
-- helligdager sjekkes i appen før denne kalles. Her håndheves det som
-- gjelder den enkelte kandidaten:
--   * sperrelisten
--   * reserverte kandidater
--   * ENK og privatpersoner som ikke er sjekket mot Reservasjonsregisteret
--   * maks antall forsøk og hviletid mellom forsøk
-- Låser som er eldre enn 30 minutter regnes som forlatt og kan tas av andre.
create function hent_neste_kandidat(p_kunde uuid, p_bruker uuid, p_ringeliste uuid)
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
            and (k.siste_forsok is null or k.siste_forsok < now() - make_interval(mins => v_hvile)))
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

-- Statistikk per selger per dag: samtaler, svar og bookede møter.
create function statistikk_per_selger(p_kunde uuid, p_fra date, p_til date, p_tidssone text default 'Europe/Oslo')
returns table (dag date, bruker_id uuid, navn text, samtaler bigint, svar bigint, moter bigint, ringetid_sekunder bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with s as (
    select (startet at time zone p_tidssone)::date as dag, bruker_id,
           count(*) as samtaler,
           count(*) filter (where besvart is not null) as svar,
           coalesce(sum(varighet_sekunder), 0) as ringetid_sekunder
      from samtaler
     where kunde_id = p_kunde and retning = 'utgaende'
       and (startet at time zone p_tidssone)::date between p_fra and p_til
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

revoke execute on function hent_neste_kandidat(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function statistikk_per_selger(uuid, date, date, text) from public, anon, authenticated;
grant execute on function hent_neste_kandidat(uuid, uuid, uuid) to service_role;
grant execute on function statistikk_per_selger(uuid, date, date, text) to service_role;
