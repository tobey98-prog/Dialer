-- Innkommende samtaler: når en kunde ringer tilbake til et av numrene våre.

-- Hvor samtalen settes over hvis selgeren ikke svarer i nettleseren. Tom
-- betyr at innringeren får beskjed om at vi ringer tilbake.
alter table kunder add column viderekobling text check (viderekobling is null or viderekobling ~ '^\+[1-9][0-9]{6,14}$');

-- Settes når kandidaten ringte tilbake uten at noen svarte. Da ligger den
-- først i køen til en selger har ringt den opp, også når CRM-en eier listen.
alter table kandidater add column ringte_tilbake timestamptz;
