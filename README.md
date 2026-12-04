# 404AI Dialer

Power dialer fra 404AI (Semedia AS). Et eget produkt med eget API, der 404AI-CRM-en er første kunde.

## Oppsett

- Next.js (App Router) på Vercel
- Supabase for database og innlogging
- Twilio som første telefonileverandør, bak telefonimodulen i `src/lib/telefoni`

Se `docs/oppsett.md` for hva som må legges inn i Supabase, Twilio og Vercel.

## Kjør lokalt

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

## Struktur

- `src/app/ring`: ringesiden for selgere, med telefon i nettleseren
- `src/app/admin`: oppsett for administratorer (API-nøkler, webhook, numre, brukere)
- `src/app/api/v1`: API-et CRM-en og andre systemer bruker, se `docs/api.md`
- `src/app/api/app`: API-et dialer-appen selv bruker for innloggede brukere
- `src/app/api/telefoni`: meldinger fra telefonileverandøren
- `src/lib/telefoni`: grensesnittet alle telefonileverandører må følge, og Twilio-modulen
- `src/lib/ko`: ringekø, samtaler og utfall
- `src/lib/regler`: ringetider og helligdager
- `supabase/migrations`: databaseskjemaet
- `docs/produktplan.md`: produktplanen med faser, status og arbeidsregler
