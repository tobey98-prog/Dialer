-- Ringetid kan slås av. Kunder som bare ringer bedrifter trenger den ikke.
-- Den som ringer forbrukere bør la den stå på: markedsføringsloven setter
-- grenser for når det er lov å ringe dem.
alter table kunder add column ringetid_paa boolean not null default true;
