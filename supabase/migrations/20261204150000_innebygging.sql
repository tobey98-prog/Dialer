-- Innebygd telefonpanel: hvilke adresser som får legge dialeren inn i sin egen
-- side. Tom liste betyr at ingen kan styre panelet utenfra. Støtter jokertegn
-- først i vertsnavnet, for eksempel https://*.eksempel.no.
alter table kunder add column innebygd_fra text[] not null default '{}';
