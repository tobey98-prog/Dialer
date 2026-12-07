-- Når selgeren sist hadde ringesiden åpen. Brukes til å vise hvem som er pålogget.
alter table brukere add column sist_sett timestamptz;
