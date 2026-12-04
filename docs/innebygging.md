# Innebygd telefonpanel

For systemer som har sin egen ringeskjerm, sine egne utfall og sin egen booking. Systemet (verten) bestemmer hvem som ringes og eier utfallet. Dialeren eier samtalen: oppringing, regler for ringetid, sperreliste og reservasjon, samtalelogg og opptak.

Selgeren trenger ingen egen innlogging i dialeren.

## Flyten

1. Serveren i vertssystemet ber om en økt for selgeren: `POST /api/v1/okter` med `{ "epost": "...", "navn": "..." }`. Svaret har en `url` med engangskode. Brukeren opprettes i dialeren første gang.
2. Vertssiden viser adressen i en iframe: `<iframe src="URL" allow="microphone; autoplay" />`. Uten `allow="microphone"` får ikke panelet ringe.
3. Før en samtale sender serveren kandidaten til dialeren med `POST /api/v1/kandidater`, som beskrevet i `api.md`. `eksternId` er id-en i vertssystemet.
4. Vertssiden ber panelet ringe: `iframe.contentWindow.postMessage({ kilde: "dialer-vert", type: "ring", eksternId }, DIALERENS_ADRESSE)`.
5. Panelet melder tilbake underveis, og dialeren sender `samtale.avsluttet` på webhook når samtalen er over.

## Meldinger

Inn til panelet:

| type | felt | virkning |
| --- | --- | --- |
| `ring` | `eksternId` | Ringer kandidaten |
| `leggPaa` | | Legger på |

Ut fra panelet, alle med `kilde: "dialer"`:

| type | felt | når |
| --- | --- | --- |
| `klar` | `bruker.navn` | Panelet er logget inn og klart |
| `status` | `eksternId`, `status` (`ringer`, `besvart`) | Underveis |
| `avsluttet` | `eksternId`, `status`, `sekunder` | Samtalen er over |
| `feil` | `eksternId`, `melding` | Samtalen kunne ikke starte |

Vertssiden bør sjekke at `event.origin` er dialerens adresse.

## Hvem får styre panelet

Panelet tar bare imot meldinger fra adresser som står i `kunder.innebygd_fra`. Tom liste betyr ingen. Jokertegn først i vertsnavnet er lov, for eksempel `https://*.eksempel.no`.

## Reglene gjelder fortsatt

Dialeren avviser oppringingen på serveren hvis det er utenfor ringetid, nummeret står på sperrelisten, kandidaten er reservert, eller et enkeltpersonforetak ikke er sjekket mot Reservasjonsregisteret. Vertssystemet kan ikke overstyre dette.
