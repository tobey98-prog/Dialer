# Oppsett av dialeren

Dette må på plass før dialeren kan ringe. Hemmeligheter legges inn i Vercel av Tobias og sendes aldri i chat.

## 1. Supabase

1. Opprett et eget Supabase-prosjekt for dialeren (region i EU).
2. Kjør migrasjonene i `supabase/migrations`.
3. Legg inn i Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (hemmelig)
4. I Supabase under Authentication, URL Configuration: sett Site URL til adressen til dialeren, og legg til `/logg-inn` som tillatt redirect.

Første kunde og første administrator legges inn rett i databasen. Etter det inviteres selgere fra Oppsett i dialeren.

## 2. Twilio

1. Lag en API-nøkkel (Standard) i Twilio-konsollen.
2. Lag en TwiML App. Sett Voice Request URL til `https://ADRESSEN/api/telefoni/twilio/tale` med metode POST.
3. Legg inn i Vercel:
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN` (hemmelig)
   - `TWILIO_API_KEY_SID`
   - `TWILIO_API_KEY_SECRET` (hemmelig)
   - `TWILIO_TWIML_APP_SID`
4. Legg inn avsendernummeret under Oppsett i dialeren. Til det norske nummeret er levert, brukes et verifisert eget nummer (Verified Caller ID i Twilio).

Hvis dialeren ligger bak et eget domene, sett også `DIALER_BASE_URL` til den offentlige adressen. Twilio signerer meldingene sine med adressen, og signaturen sjekkes på hver melding.

## 3. Koble til CRM-en

1. Logg inn som administrator og gå til Oppsett.
2. Lag en API-nøkkel og legg den inn som hemmelighet i CRM-en.
3. Legg inn webhook-adressen til CRM-en og lag en webhook-hemmelighet.
4. CRM-en sender kandidater med `POST /api/v1/kandidater` og tar imot utfall på webhooken. Se `docs/api.md`.

## 4. Innkommende samtaler

1. Logg inn som administrator, gå til Oppsett og trykk Koble numrene til dialeren. Da peker numrene hos Twilio til `/api/telefoni/twilio/innkommende`.
2. Legg inn et reservenummer hvis samtaler skal settes over når selgeren ikke svarer.

Når en kunde ringer tilbake, ringer det i nettleseren til selgeren som ringte dem sist. Selgeren må ha ringesiden åpen. Svarer ikke selgeren innen 20 sekunder, settes samtalen over til reservenummeret. Svarer ingen, får kunden beskjed om at dere ringer tilbake, og kandidaten legges først i køen.

Bytter dialeren adresse, må numrene kobles på nytt.
