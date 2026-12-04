# 404AI Dialer

Power dialer fra 404AI (Semedia AS). Et eget produkt med eget API, der 404AI-CRM-en er første kunde.

## Oppsett

- Next.js (App Router) på Vercel
- Supabase for database og innlogging (kommer)
- Twilio som første telefonileverandør, bak telefonimodulen i `src/lib/telefoni`

## Kjør lokalt

```bash
npm install
npm run dev
```

## Struktur

- `src/app` – sider og API-ruter
- `src/app/api/health` – enkel statussjekk
- `src/lib/telefoni` – grensesnittet alle telefonileverandører må følge
- `docs/produktplan.md` – produktplanen med faser, status og arbeidsregler
