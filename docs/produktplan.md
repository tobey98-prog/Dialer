# Produktplan: 404AI Dialer

Sist oppdatert: 4. desember 2026

404AI (Semedia AS) bygger en egen power dialer som et selvstendig produkt med eget API. 404AI-CRM-en blir første kunde, og produktet kan senere selges som whitelabel til kunder som bruker det i vårt CRM, som egen app eller i sitt eget system.

## Status

- Grunnprosjektet er satt opp: Next.js i dette repoet, deployet på Vercel (prosjekt `404ai-dialer`).
- Koden for første del av fase 1 er skrevet: databaseskjema, API for CRM-en med nøkkel, Twilio-modul, ringekø med power dialing, automatisk avslutning, valg av avsendernummer, samtalelogg, utfall via webhook, regler (ringetider, helligdager, sperreliste, Reservasjonsregisteret), opptak som valg, statistikk per selger, innlogging og oppsettside. Se `docs/api.md` og `docs/oppsett.md`.
- Testet så langt: køen og reglene mot en lokal database, og Twilio-modulen med automatiske tester. Ikke testet med ekte samtaler ennå. Punktene under "Hva som bygges" krysses av når de er prøvd med ekte samtaler.
- Supabase-prosjektet `404ai-dialer` (ref `afjzqcmblavymllmjeey`, region Stockholm) er opprettet, skjemaet er kjørt og 404AI ligger inne som første kunde.
- Ikke gjort: nøklene er ikke lagt inn i Vercel, første administrator er ikke opprettet, CRM-en er ikke koblet til, og innkommende samtaler (PPL-numrene) er ikke bygget.
- Twilio: Regulatory Bundle for Norge (Local, Business) er godkjent. Bestilling av norsk nummer via "Exclusive Number"-skjemaet er sendt, og nummeret er ikke levert ennå.
- Vercel-prosjektet står på Hobby-planen. Det må over på Pro før dialeren selges til kunder.

## Mål og prinsipper

Målet er en norsk power dialer som 404AI eier, bruker selv og kan selge videre under egen eller kundens merkevare.

### Tre måter kunden kan bruke dialeren

| Bruksmåte | For hvem | Hvordan |
| --- | --- | --- |
| I 404AI-CRM-en | Kunder som kjøper CRM og dialer samlet, og 404AI selv | Ringemodus i CRM-en henter køen og logger utfall via dialerens API |
| Som egen app | Salgskontorer uten eget CRM, eller som vil holde ringingen adskilt | Egen innlogging, opplasting av ringelister, egen rapport |
| I kundens eget CRM | Kunder med HubSpot, Pipedrive, Salesforce eller eget system | En "Ring"-knapp eller et dialervindu de legger inn, pluss API og webhooks som sender utfall tilbake |

### Prinsipper

1. Dialeren er et eget produkt med eget API. 404AI-CRM-en er første kunde og bruker samme API som eksterne kunder.
2. Telefonileverandøren ligger bak en egen modul. Vi starter med Twilio og kan bytte til 46elks, Telnyx eller egen SIP-trunk uten at kundene merker det.
3. Alt er bygget for flere kunder fra start: hver kunde har egne brukere, lister, numre og data.
4. Reglene for telefonsalg er en del av produktet: ringetider, sperreliste og sjekk mot Reservasjonsregisteret.

## Arkitektur

```
404AI-CRM          Egen dialer-app        Kundens eget CRM
(ringemodus        (innlogging og         (Ring-knapp, API
 via API)           CSV-lister)            og webhooks)
     |                   |                      |
     v                   v                      v
+---------------------------------------------------------+
| Dialer-motoren, som 404AI eier og selger                |
| Ringekø og power dialing                                |
| Utfall, samtalelogg og opptak                           |
| Kunder, whitelabel, API og webhooks                     |
| Ringetider, sperreliste, Reservasjonsregisteret         |
+---------------------------------------------------------+
                         |
                         v
+---------------------------------------------------------+
| Telefonimodul: samme grensesnitt uansett leverandør     |
+---------------------------------------------------------+
     |                   |                      |
     v                   v                      v
  Twilio          46elks eller Telnyx     Egen SIP-trunk
  (fase 1)        (fase 4)                (Telenor eller Telia,
                                           ved høyt volum)
     |                   |                      |
     v                   v                      v
     Det norske telefonnettet og den som blir ringt
```

Alt over telefonimodulen eier 404AI. Alt under leies og kan byttes uten at kundene merker det.

## Teknisk oppsett

- **Kode:** Next.js (App Router) i dette repoet, deployet på Vercel.
- **Database og innlogging:** eget Supabase-prosjekt for dialeren, adskilt fra CRM-en.
- **Telefoni:** Twilio Voice, med telefon i nettleseren, bak telefonimodulen.
- **CRM-en** ligger i Lovable (prosjekt-id `f849a108-8642-4830-8553-ade2f4a7557b`) og blir der. Den kobles til dialeren via API-et.
- **Hemmeligheter:** Twilio-nøkler og andre nøkler legges inn som miljøvariabler i Vercel av Tobias. De skal aldri sendes i chat eller ligge i repoet.

## Fase 1: power dialer for egne selgere

Målet er at 404AI sine møtebookere ringer hele dagen fra nettleseren via dialeren, og at alle samtaler og utfall havner i CRM-en uten manuelt arbeid.

### Hva som bygges

- [ ] Eget Supabase-prosjekt med tabeller for kunder (tenants), brukere, numre, ringelister, kandidater, samtaler og utfall
- [ ] API som CRM-en kaller med en nøkkel
- [ ] Telefonimodul mot Twilio: Twilio Voice i nettleseren, slik at selgeren ringer med headset uten egen telefon
- [ ] Ringekø: CRM-en sender kandidater til dialeren, dialeren gir selgeren neste i køen
- [ ] Power dialing: når utfallet er registrert, ringer dialeren automatisk neste kandidat
- [ ] Automatisk avslutning: samtalen legges på når selgeren lagrer utfallet
- [ ] Valg av avsendernummer per kunde eller kampanje
- [ ] Samtalelogg: start, slutt, varighet og status lagres på kandidaten
- [ ] Utfall sendes tilbake til CRM-en via webhook, med samme utfall som ringemodus har i dag: snakket med, møte booket, ring tilbake, ikke svar, nei takk, feil nummer
- [ ] Regler: ringetider, sperreliste, og ENK som ikke er sjekket mot Reservasjonsregisteret blir aldri ringt
- [ ] Opptak av samtaler som valg, av som standard
- [ ] Enkel statistikk per selger: samtaler, svar og booket møter per dag
- [ ] Innkommende samtaler: oppslag på nummer, og PPL-numrene flyttes fra CRM-en til dialeren, slik at all telefoni ligger ett sted

### Avhengigheter

- Norsk nummer fra Twilio. Til det kommer, testes utgående samtaler med et verifisert eget nummer som avsender.
- Twilio-nøkler legges inn som miljøvariabler i Vercel av Tobias.

### Ferdig når

Alle møtebookerne har ringt via dialeren i to uker, og alle samtaler og utfall ligger riktig i CRM-en.

## Fase 2: flere kunder og whitelabel

Målet er at en ny kunde kan settes opp på en dag, med egen merkevare, egne brukere og egne numre, uten at noe må kodes.

- [ ] Kunder (tenants) med egne brukere, roller, lister, numre og data, adskilt fra hverandre
- [ ] Whitelabel per kunde: logo, farger, navn på produktet og eget domene, for eksempel ring.kundensfirma.no
- [ ] Egen app for kunder uten CRM: innlogging, opplasting av ringelister fra CSV, kampanjer og rapport
- [ ] API-nøkler og webhooks per kunde, med dokumentasjon
- [ ] Numre per kunde, kjøpt via egen underkonto hos telefonileverandøren
- [ ] Måling av bruk per kunde: antall brukere og ringeminutter
- [ ] Adminside for 404AI: opprette kunder, se bruk og stenge tilgang

**Ferdig når:** en testkunde er satt opp med egen logo og eget domene, har ringt fra egen app og fått utfall tilbake via webhook.

## Fase 3: klar for salg

Målet er at 404AI lovlig kan selge dialeren til den første betalende kunden.

### Juridisk

- [ ] Registrere Semedia AS hos Nkom som tilbyder av elektronisk kommunikasjonstjeneste, før første kunde får numre
- [ ] Databehandleravtale (GDPR) som kundene signerer, siden vi behandler samtaledata og opptak på deres vegne
- [ ] Vilkår og tjenestenivå: oppetid, support og hva som skjer ved feil hos telefonileverandøren
- [ ] Avtale med Brønnøysundregistrene om oppslag i Reservasjonsregisteret, eller innkjøpt vask av lister
- [ ] Regler for opptak: informasjon til den som blir ringt, og lagringstid

### Kommersielt

- [ ] Prismodell: pris per bruker i måneden pluss ringeminutter med påslag. Prisene settes når vi kjenner kostnaden per minutt fra fase 1
- [ ] Pakker: dialer alene, dialer med 404AI-CRM, og whitelabel for partnere
- [ ] Fakturering av bruk hver måned, først manuelt i DNB Regnskap ut fra bruksrapporten
- [ ] Salgsmateriell, demo og en pilotkunde med redusert pris mot tilbakemeldinger
- [ ] Vercel-prosjektet over på Pro-planen

**Ferdig når:** første eksterne kunde har signert, ringer via dialeren og har fått sin første faktura.

## Fase 4: integrasjoner og egen telefoni

Målet er at dialeren passer inn i de vanligste CRM-ene, og at kostnaden per minutt går ned når volumet øker.

- [ ] "Ring"-knapp og dialervindu som kunder kan legge inn i sitt eget system med en kodelinje
- [ ] Ferdige koblinger mot HubSpot og Pipedrive, deretter etter hva kundene spør om
- [ ] Predictive dialer: ringer flere nummer samtidig og kobler til ledig selger når noen svarer, med grenser for avbrutte samtaler
- [ ] Gjenkjenning av telefonsvarer, så selgeren slipper å høre på dem
- [ ] AI på samtalene: transkripsjon, oppsummering og forslag til utfall
- [ ] Ekstra telefonileverandør (46elks eller Telnyx) eller egen SIP-trunk mot Telenor eller Telia, når minuttkostnaden gjør det lønnsomt

Rekkefølgen i denne fasen styres av hva betalende kunder etterspør. Predictive dialing kan kreve en egen server ved siden av Vercel.

## Referanse: Nextcom

Nextcom Evolution AS er den norske aktøren vi sammenligner oss med. Fra det de selv skriver offentlig:

- Utgående: selgeren får et kundekort, og oppringingen kan være manuell, automatisk, etter et valgt tidsrom eller ved klikk på nummeret.
- Samtalen kan avsluttes automatisk når selgeren har lagret en hendelse på kunden, og de velger hvilket nummer mottakeren ser.
- Innkommende: kunden slås opp på nummeret, kundekortet med historikk hentes frem, og ukjente numre får nytt kundekort.
- Predictive dialer, opptak, medlytt, håndtering av tilbakeringing og tale-til-tekst.
- Telefonien deres går gjennom Telenor.

Skjermbildene deres ligger bak innlogging og er ikke sett. Vi bruker funksjonene som referanse, ikke designet.

## Beslutninger og åpne spørsmål

### Besluttet

- Dialeren bygges som et eget produkt med eget API, og 404AI-CRM-en er første kunde.
- Twilio er telefonileverandør i starten. Andre leverandører kobles på senere bak samme modul.
- Dialeren bygges med GitHub, Vercel og Supabase, ikke i Lovable. CRM-en blir i Lovable og kobles til via API-et.

### Åpent

- [ ] Navn på produktet
- [ ] Når kommer norsk nummer fra Twilio? Svar fra 46elks om norske fastnumre med Voice og videresalg via underkontoer
- [ ] Skal samtaler tas opp som standard, og hvor lenge skal opptak lagres?
- [ ] Hvordan vi skal sjekke ENK mot Reservasjonsregisteret i praksis: avtale med Brønnøysund eller kjøpt vask
- [ ] Pris per bruker og påslag på minutter, når vi har tall fra fase 1
- [ ] Hvem tar support når eksterne kunder er i gang

## Arbeidsregler for dette prosjektet

- Skriv til Tobias på norsk. Bruk aldri tankestrek, skriv "en" og ikke "én", og bruk aldri bokstaven "é".
- Ikke publiser eller lanser noe for kunder uten at Tobias har godkjent det.
- Be aldri om API-nøkler eller hemmeligheter i chat.
- Ingen oppdiktede tall, priser eller resultater.
- Git-commits skal ha forfatter `tobey98-prog` med e-post `354373018+tobey98-prog@users.noreply.github.com`, ellers stopper Vercel deployen.
