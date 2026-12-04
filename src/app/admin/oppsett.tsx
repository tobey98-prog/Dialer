"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, IkkeInnlogget } from "@/lib/klient/api";

interface Data {
  kunde: { navn: string; ringetidFra: string; ringetidTil: string; webhookUrl: string | null; harWebhookHemmelighet: boolean; opptakStandard: boolean; maksForsok: number; hvileMinutter: number; spreForsok: boolean; tiderUrl: string | null; viderekobling: string | null; ringetidPaa: boolean };
  numre: { id: string; nummer: string; etikett: string | null; standard: boolean; aktiv: boolean }[];
  ringelister: { id: string; navn: string; nummer_id: string | null }[];
  brukere: { id: string; navn: string; epost: string; rolle: string; aktiv: boolean }[];
  webhookHemmelighet?: string;
}
interface Nokkel {
  id: string;
  navn: string;
  prefiks: string;
  sist_brukt: string | null;
  tilbakekalt: string | null;
}
interface Rad {
  dag: string;
  brukerId: string;
  navn: string | null;
  samtaler: number;
  svar: number;
  moter: number;
}

const felt = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:focus:border-neutral-100";
const knapp = "rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900";
const boks = "flex flex-col gap-4 rounded-2xl border border-neutral-200 p-6 dark:border-neutral-800";

function Hemmelig({ tittel, verdi }: { tittel: string; verdi: string }) {
  return (
    <div role="status" className="rounded-lg bg-amber-50 p-4 text-sm dark:bg-amber-950">
      <p className="font-medium">{tittel}</p>
      <p className="mt-1">Kopier den nå. Den vises ikke igjen.</p>
      <code className="mt-2 block break-all rounded bg-white px-2 py-1.5 dark:bg-neutral-900">{verdi}</code>
    </div>
  );
}

export default function Oppsett() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [nokler, setNokler] = useState<Nokkel[]>([]);
  const [rader, setRader] = useState<Rad[]>([]);
  const [nyNokkel, setNyNokkel] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  /** Kjører et kall og viser feilen hvis det går galt. */
  async function kjor(jobb: () => Promise<void>) {
    setFeil(null);
    setMelding(null);
    try {
      await jobb();
    } catch (e) {
      if (e instanceof IkkeInnlogget) router.replace("/logg-inn");
      else setFeil(e instanceof Error ? e.message : "Noe gikk galt.");
    }
  }

  const hentNokler = async () => setNokler((await api<{ nokler: Nokkel[] }>("/api/app/admin/nokler")).nokler);

  useEffect(() => {
    (async () => {
      try {
        setData(await api<Data>("/api/app/admin/oppsett"));
        setNokler((await api<{ nokler: Nokkel[] }>("/api/app/admin/nokler")).nokler);
        setRader((await api<{ rader: Rad[] }>("/api/app/statistikk")).rader);
      } catch (e) {
        if (e instanceof IkkeInnlogget) router.replace("/logg-inn");
        else setFeil(e instanceof Error ? e.message : "Noe gikk galt.");
      }
    })();
  }, [router]);

  const endre = (body: Record<string, unknown>) =>
    kjor(async () => setData(await api<Data>("/api/app/admin/oppsett", { method: "PATCH", body })));

  function skjema(handler: (verdier: Record<string, string>, form: HTMLFormElement) => Promise<void>) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const verdier = Object.fromEntries(new FormData(form)) as Record<string, string>;
      void handler(verdier, form);
    };
  }

  if (!data) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-6">
        {feil ? <p role="alert" className="text-red-600 dark:text-red-400">{feil}</p> : <p className="text-neutral-500">Laster</p>}
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">{data.kunde.navn}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Oppsett</h1>
        </div>
        <Link className="text-sm underline" href="/ring">Til ringing</Link>
      </header>

      {/* Meldingene følger med når man blar, så svaret på et trykk langt nede på siden synes. */}
      {feil && <p role="alert" className="sticky top-3 z-10 rounded-lg bg-red-50 px-4 py-3 shadow-md text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{feil}</p>}
      {melding && <p role="status" className="sticky top-3 z-10 rounded-lg bg-emerald-50 px-4 py-3 font-medium text-emerald-900 shadow-md text-sm">{melding}</p>}

      <section className={boks}>
        <h2 className="text-lg font-semibold">I dag</h2>
        {rader.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-1 font-medium">Selger</th>
                <th className="py-1 text-right font-medium">Samtaler</th>
                <th className="py-1 text-right font-medium">Svar</th>
                <th className="py-1 text-right font-medium">Møter</th>
              </tr>
            </thead>
            <tbody>
              {rader.map((r) => (
                <tr key={r.dag + r.brukerId} className="border-t border-neutral-200 dark:border-neutral-800">
                  <td className="py-1.5">{r.navn ?? "Ukjent"}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.samtaler}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.svar}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.moter}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-neutral-500">Ingen samtaler i dag ennå.</p>
        )}
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">API-nøkler</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">CRM-en bruker en nøkkel for å sende kandidater og hente samtalelogg.</p>
        {nyNokkel && <Hemmelig tittel="Ny API-nøkkel" verdi={nyNokkel} />}
        <ul className="flex flex-col text-sm">
          {nokler.map((n) => (
            <li key={n.id} className="flex items-center justify-between gap-3 border-t border-neutral-200 py-2 dark:border-neutral-800">
              <span className={n.tilbakekalt ? "text-neutral-400 line-through" : ""}>
                {n.navn} <code className="text-neutral-500">{n.prefiks}…</code>
              </span>
              {n.tilbakekalt ? (
                <span className="text-neutral-500">Trukket tilbake</span>
              ) : (
                <button
                  className="underline"
                  onClick={() => {
                    if (!confirm(`Trekke tilbake nøkkelen ${n.navn}? Den slutter å virke med en gang.`)) return;
                    void kjor(async () => {
                      await api(`/api/app/admin/nokler/${n.id}`, { method: "DELETE" });
                      await hentNokler();
                    });
                  }}
                >
                  Trekk tilbake
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={skjema((v, form) =>
            kjor(async () => {
              const svar = await api<{ nokkel: string }>("/api/app/admin/nokler", { body: { navn: v.navn } });
              setNyNokkel(svar.nokkel);
              form.reset();
              await hentNokler();
            }),
          )}
        >
          <input className={felt} name="navn" required placeholder="Navn, for eksempel 404AI-CRM" aria-label="Navn på nøkkelen" />
          <button className={knapp}>Lag nøkkel</button>
        </form>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Ringetid</h2>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={data.kunde.ringetidPaa} onChange={(e) => endre({ ringetidPaa: e.target.checked })} />
          <span>
            Stopp ringing utenfor {data.kunde.ringetidFra} til {data.kunde.ringetidTil} på hverdager, og på helligdager. La den stå på hvis dere
            ringer forbrukere. Ringer dere bare bedrifter, kan den være av.
          </span>
        </label>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Gjenoppringing</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Den som ikke svarer, blir liggende i listen og kommer tilbake i køen av seg selv. Her bestemmer du hvor mange ganger og hvor tett.
        </p>
        <form
          className="flex flex-col gap-3"
          onSubmit={skjema((v) =>
            endre({ maksForsok: Number(v.maksForsok), hvileMinutter: Math.round(Number(v.hvileTimer.replace(",", ".")) * 60), spreForsok: v.spreForsok === "on" }).then(() =>
              setMelding("Reglene for gjenoppringing er lagret."),
            ),
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Antall forsøk per kandidat
              <input className={felt} name="maksForsok" type="number" min={1} max={10} required defaultValue={data.kunde.maksForsok} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Timer mellom to forsøk
              <input className={felt} name="hvileTimer" type="number" min={0.25} max={168} step={0.25} required defaultValue={data.kunde.hvileMinutter / 60} />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="spreForsok" className="mt-0.5 size-4" defaultChecked={data.kunde.spreForsok} />
            <span>
              Spre forsøkene utover dagen. Fra og med tredje forsøk ringes kandidaten neste arbeidsdag, om formiddagen hvis forrige forsøk var om
              ettermiddagen, og omvendt.
            </span>
          </label>
          <button className={`${knapp} self-start`}>Lagre</button>
        </form>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Innkommende samtaler</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Når en kunde ringer tilbake, ringer det i nettleseren til selgeren som ringte dem sist, og kundekortet åpnes. Svarer ikke selgeren,
          settes samtalen over til reservenummeret. Svarer ingen, får kunden beskjed om at dere ringer tilbake, og legges først i køen.
        </p>
        <button
          className={`${knapp} self-start`}
          onClick={() =>
            kjor(async () => {
              const svar = await api<{ koblet: number; numre: number }>("/api/app/admin/innkommende", { method: "POST" });
              setMelding(`${svar.koblet} av ${svar.numre} numre er koblet til dialeren.`);
            })
          }
        >
          Koble numrene til dialeren
        </button>
        <form className="flex gap-2" onSubmit={skjema((v) => endre({ viderekobling: v.nummer }).then(() => setMelding("Reservenummeret er lagret.")))}>
          <input className={felt} name="nummer" type="tel" defaultValue={data.kunde.viderekobling ?? ""} placeholder="Reservenummer, for eksempel 400 00 000" aria-label="Reservenummer" />
          <button className={knapp}>Lagre</button>
        </form>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Ledige møtetider</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Når en selger booker møte, spør dialeren denne adressen om ledige tider den valgte dagen. Uten adresse vises alle halvtimer i ringetiden.
        </p>
        <form className="flex gap-2" onSubmit={skjema((v) => endre({ tiderUrl: v.url }).then(() => setMelding("Adressen for ledige møtetider er lagret.")))}>
          <input className={felt} name="url" type="url" defaultValue={data.kunde.tiderUrl ?? ""} placeholder="https://" aria-label="Adresse for ledige møtetider" />
          <button className={knapp}>Lagre</button>
        </form>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Webhook til CRM-en</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Dialeren sender utfall og avsluttede samtaler hit. Meldingene signeres med hemmeligheten i headeren X-Dialer-Signatur.
        </p>
        <form className="flex gap-2" onSubmit={skjema((v) => endre({ webhookUrl: v.url }).then(() => setMelding("Webhook-adressen er lagret.")))}>
          <input className={felt} name="url" type="url" defaultValue={data.kunde.webhookUrl ?? ""} placeholder="https://" aria-label="Webhook-adresse" />
          <button className={knapp}>Lagre</button>
        </form>
        {data.webhookHemmelighet && <Hemmelig tittel="Ny webhook-hemmelighet" verdi={data.webhookHemmelighet} />}
        <button
          className="self-start text-sm underline"
          onClick={() => {
            if (data.kunde.harWebhookHemmelighet && !confirm("Lage ny hemmelighet? Den gamle slutter å virke.")) return;
            void endre({ nyWebhookHemmelighet: true });
          }}
        >
          {data.kunde.harWebhookHemmelighet ? "Lag ny hemmelighet" : "Lag hemmelighet"}
        </button>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Avsendernumre</h2>
        <ul className="flex flex-col text-sm">
          {data.numre.map((n) => (
            <li key={n.id} className="flex justify-between border-t border-neutral-200 py-2 dark:border-neutral-800">
              <span>
                {n.nummer} {n.etikett && <span className="text-neutral-500">{n.etikett}</span>}
              </span>
              {n.standard && <span className="text-neutral-500">Standard</span>}
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={skjema((v, form) =>
            endre({ nyttNummer: { nummer: v.nummer, etikett: v.etikett, standard: v.standard === "on" } }).then(() => form.reset()),
          )}
        >
          <input className={`${felt} max-w-44`} name="nummer" required placeholder="+47" aria-label="Nummer" />
          <input className={`${felt} max-w-52`} name="etikett" placeholder="Navn på nummeret" aria-label="Navn på nummeret" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="standard" className="size-4" /> Standard
          </label>
          <button className={knapp}>Legg til</button>
        </form>
        {data.ringelister.length > 0 && data.numre.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Nummer per ringeliste</h3>
            {data.ringelister.map((l) => (
              <label key={l.id} className="flex items-center justify-between gap-3 text-sm">
                {l.navn}
                <select
                  className={`${felt} max-w-56`}
                  value={l.nummer_id ?? ""}
                  onChange={(e) => endre({ ringeliste: { id: l.id, nummerId: e.target.value || null } })}
                >
                  <option value="">Standardnummeret</option>
                  {data.numre.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.nummer}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Opptak</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={data.kunde.opptakStandard} onChange={(e) => endre({ opptakStandard: e.target.checked })} />
          Ta opp samtaler som standard
        </label>
        <p className="text-sm text-neutral-500">Den som blir ringt må få beskjed om at samtalen tas opp.</p>
      </section>

      <section className={boks}>
        <h2 className="text-lg font-semibold">Brukere</h2>
        <ul className="flex flex-col text-sm">
          {data.brukere.map((b) => (
            <li key={b.id} className="flex justify-between gap-3 border-t border-neutral-200 py-2 dark:border-neutral-800">
              <span>
                {b.navn} <span className="text-neutral-500">{b.epost}</span>
              </span>
              <span className="text-neutral-500">{b.rolle === "admin" ? "Administrator" : "Selger"}</span>
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={skjema((v, form) =>
            kjor(async () => {
              await api("/api/app/admin/brukere", { body: { navn: v.navn, epost: v.epost } });
              form.reset();
              setData(await api<Data>("/api/app/admin/oppsett"));
              setMelding("Invitasjonen er sendt på e-post.");
            }),
          )}
        >
          <input className={`${felt} max-w-52`} name="navn" required placeholder="Navn" aria-label="Navn" />
          <input className={`${felt} max-w-64`} name="epost" type="email" required placeholder="E-post" aria-label="E-post" />
          <button className={knapp}>Inviter selger</button>
        </form>
      </section>
    </main>
  );
}
