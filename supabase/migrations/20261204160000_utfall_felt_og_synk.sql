-- Ekstra felt på et utfall, for eksempel kontaktperson og møtetype når et møte
-- er booket. Sendes videre til CRM-en i webhooken.
alter table utfall add column felt jsonb not null default '{}';
