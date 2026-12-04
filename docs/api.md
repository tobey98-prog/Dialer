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
- `organisasjonsform` `ENK` og `PRIVAT` blir aldri ringt før `reservasjonSjekket` er satt. Send `true` (sjekket nå) eller et tidspunkt.
- `reservert: true` betyr at kandidaten står i Reservasjonsregisteret. Den blir aldri ringt.
- `data` vises for selgeren på kandidatkortet.
- Maks 1000 kandidater per kall.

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

Gir en adresse til telefonpanelet med engangskode, så selgeren slipper egen innlogging. Se `innebygging.md`.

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
    "registrert": "2026-12-04T10:15:00.000Z",
    "kandidat": { "id": "...", "eksternId": "lead-881", "telefon": "+4722334455", "status": "ferdig", "antallForsok": 1 },
    "bruker": { "id": "...", "navn": "Anna Selger", "epost": "anna@404ai.no" },
    "samtale": { "id": "...", "status": "besvart", "fra": "+47...", "til": "+4722334455", "startet": "...", "besvart": "...", "avsluttet": null, "varighetSekunder": null, "opptakUrl": null }
  }
}
```

Utfallene er de samme som i ringemodus i CRM-en: `snakket_med`, `mote_booket`, `ring_tilbake`, `ikke_svar`, `nei_takk`, `feil_nummer`.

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
