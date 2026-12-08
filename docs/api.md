# API for 404AI Dialer

API-et er det samme for 404AI-CRM-en og for eksterne kunder. Alle kall går mot `/api/v1` og bruker en API-nøkkel:

```
Authorization: Bearer dk_...
```

Nøkler lages av en administrator under Oppsett i dialeren. Nøkkelen vises en gang og lagres bare som hash.

Feil kommer alltid på samme form:

```json
{ "feil": { "kode": "ugyldig_nokkel", "melding": "API-nøkkelen er ugyldig eller tilbakekalt." } }
```

## Sende kandidater til en ringeliste

`POST /api/v1/kandidater`

```json
{
  "ringeliste": { "eksternId": "kampanje-12", "navn": "Regnskapskontorer Oslo" },
  "tilbakestill": false,
  "kandidater": [
    {
      "eksternId": "lead-881",
      "navn": "Kari Nordmann",
      "firma": "Nordmann Regnskap AS",
      "telefon": "22 33 44 55",
      "orgnr": "999888777",
      "organisasjonsform": "AS",
      "reservasjonSjekket": null,
      "reservert": false,
      "prioritet": 0,
      "data": { "Bransje": "Regnskap" }
    }
  ]
}
```

- Ringelisten opprettes hvis `eksternId` ikke finnes fra før.
- `eksternId` på kandidaten er id-en i CRM-en. Finnes kandidaten fra før, blir den oppdatert og beholder statusen sin i køen.
- `tilbakestill: true` legger kandidatene i køen på nytt og nullstiller antall forsøk.
- `telefon` gjøres om til E.164. Numre uten landkode regnes som norske.
- `data` vises på kundekortet. En verdi som er en `https://`-adresse vises som en lenke selgeren kan åpne i ny fane. Står `{selger}` i adressen, byttes det med det som står foran `@` i e-posten til selgeren som er logget inn, slik at CRM-en kan vite hvem som åpnet lenken.
- `organisasjonsform` `ENK` og `PRIVAT` blir aldri ringt før `reservasjonSjekket` er satt. Send `true` (sjekket nå) eller et tidspunkt.
- `reservert: true` betyr at kandidaten står i Reservasjonsregisteret. Den blir aldri ringt.
- `data` vises for selgeren på kandidatkortet.
- `erstatt: true` betyr at kallet inneholder hele ringelisten. Kandidater i listen som ikke er med, tas ut av køen. Kandidater som er ferdige i dialeren, men er med i kallet, legges i køen igjen. Slik eier CRM-en hvem som skal ringes. Hviletiden mellom to forsøk gjelder fortsatt.
- Maks 1000 kandidater per kall.

### Den som ikke svarer

En kandidat som ikke svarer, blir liggende i samme ringeliste og kommer tilbake i køen av seg selv. Kunden setter antall forsøk og tiden mellom to forsøk under Oppsett. Med spredning på ringes kandidaten fra og med tredje forsøk neste arbeidsdag, på den andre halvdelen av dagen. Når siste forsøk er brukt, får kandidaten status `ferdig`, og det står i `utfall.registrert`. Sender CRM-en hele listen med `erstatt`, er det CRM-en som bestemmer når neste forsøk kommer, og da gjelder bare tiden mellom to forsøk her.

Svar:

```json
{
  "ringeliste": { "id": "...", "eksternId": "kampanje-12", "navn": "Regnskapskontorer Oslo" },
  "lagret": 1,
  "avvist": [{ "eksternId": "lead-882", "grunn": "ugyldig telefonnummer" }]
}
```

## Hente en kandidat med samtalelogg

`GET /api/v1/kandidater/{eksternId}`

Gir status i køen, antall forsøk, alle samtaler (start, svar, slutt, varighet, status) og alle utfall.

## Ta en kandidat ut av køen

`DELETE /api/v1/kandidater/{eksternId}`

Kandidaten blir ikke ringt mer. Samtalelogg og utfall blir liggende.

## Økt for innebygd telefonpanel

`POST /api/v1/okter` med `{ "epost": "selger@firma.no", "navn": "Anna Selger" }`

Gir en adresse til telefonpanelet med engangskode, så selgeren slipper egen innlogging. Se `innebygging.md`. Med `"side": "ring"` går adressen til hele ringesiden i stedet, med kø og utfall.

```json
{ "url": "https://.../innebygd#kode=...", "bruker": { "id": "...", "navn": "Anna Selger", "epost": "selger@firma.no" } }
```

## Sperreliste

`POST /api/v1/sperreliste` med `{ "telefon": "+4722334455", "grunn": "Ba om å ikke bli ringt" }`

`DELETE /api/v1/sperreliste?telefon=+4722334455`

Numre på sperrelisten blir aldri ringt, uansett ringeliste.

## Statistikk

`GET /api/v1/statistikk?fra=2026-12-01&til=2026-12-04`

Samtaler, svar, bookede møter og ringetid per selger per dag. Uten datoer gis dagens tall.

## Webhooks fra dialeren

Dialeren sender hendelser som `POST` med JSON til webhook-adressen som er satt under Oppsett.

- `X-Dialer-Hendelse`: navnet på hendelsen
- `X-Dialer-Signatur`: `sha256=` fulgt av HMAC-SHA256 av hele innholdet, med webhook-hemmeligheten som nøkkel. Mottakeren bør sjekke signaturen.

### utfall.registrert

Sendes når selgeren lagrer et utfall.

```json
{
  "hendelse": "utfall.registrert",
  "tidspunkt": "2026-12-04T10:15:00.000Z",
  "data": {
    "id": "...",
    "utfall": "mote_booket",
    "notat": "Møte på Teams",
    "ringTilbakeTid": null,
    "moteTid": "2026-12-08T09:00:00.000Z",
    "felt": { "kontaktperson": "Kari Nordmann", "epost": "kari@firma.no", "mobil": "+4799887766", "motetype": "video" },
    "registrert": "2026-12-04T10:15:00.000Z",
    "kandidat": { "id": "...", "eksternId": "lead-881", "telefon": "+4722334455", "status": "ferdig", "antallForsok": 1 },
    "bruker": { "id": "...", "navn": "Anna Selger", "epost": "anna@404ai.no" },
    "samtale": { "id": "...", "status": "besvart", "fra": "+47...", "til": "+4722334455", "startet": "...", "besvart": "...", "avsluttet": null, "varighetSekunder": null, "opptakUrl": null }
  }
}
```

`id` er unik per utfall. Bruk den til å unngå at samme utfall behandles to ganger.

**Møte booket bekreftes av mottakeren.** For `mote_booket` venter dialeren på svaret før utfallet lagres, så selgeren får beskjed mens kunden er på tråden. Svar `200` når møtet er opprettet. Svar `409` eller `422` med `{ "feil": { "melding": "Tiden er opptatt. Velg en annen tid." } }` for å avvise: selgeren ser meldingen og velger på nytt. `felt` har kontaktperson, e-post, mobil og møtetype (`video`, `telefon`, `fysisk`). Andre utfall sendes etter at de er lagret, og svaret påvirker dem ikke.

Utfallene er de samme som i ringemodus i CRM-en: `snakket_med`, `mote_booket`, `ring_tilbake`, `ikke_svar`, `nei_takk`, `feil_nummer`.

## Ledige møtetider

Legges det inn en adresse for ledige møtetider under Oppsett, spør dialeren den når en selger skal booke møte og har valgt dag:

`POST <adressen>` med samme signatur som webhooks (`X-Dialer-Signatur`).

```json
{ "dato": "2026-12-08", "tidssone": "Europe/Oslo", "bruker": { "navn": "Anna Selger", "epost": "anna@404ai.no" }, "kandidat": { "eksternId": "lead-881" } }
```

Svar med starttidene som er ledige den dagen:

```json
{ "tider": ["2026-12-08T08:00:00.000Z", "2026-12-08T08:30:00.000Z"] }
```

Svarer ikke adressen innen seks sekunder, eller er den ikke satt, vises alle halvtimer i ringetiden.

### samtale.avsluttet

Sendes når samtalen er over, med endelig status og varighet. Sendes en gang til hvis et opptak blir klart etterpå.

```json
{
  "hendelse": "samtale.avsluttet",
  "tidspunkt": "2026-12-04T10:15:03.000Z",
  "data": {
    "kandidat": { "id": "...", "eksternId": "lead-881" },
    "brukerId": "...",
    "bruker": { "id": "...", "navn": "Anna Selger", "epost": "anna@404ai.no" },
    "samtale": { "id": "...", "status": "avsluttet", "fra": "+47...", "til": "+4722334455", "startet": "...", "besvart": "...", "avsluttet": "...", "varighetSekunder": 184, "opptakUrl": null }
  }
}
```

Alle forsøk logges i tabellen `webhook_leveranser`. Automatisk ny sending ved feil er ikke bygget ennå.
