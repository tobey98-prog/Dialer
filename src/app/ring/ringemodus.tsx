"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Call, Device } from "@twilio/voice-sdk";
import { api, IkkeInnlogget } from "@/lib/klient/api";
import { supabase } from "@/lib/klient/supabase";

interface Meg {
  bruker: { id: string; navn: string; rolle: "selger" | "admin" };
  kunde: { navn: string };
  ringetid: { tillatt: boolean; grunn: string | null };
  ringelister: { id: string; navn: string; iKo: number }[];
}
interface Kandidat {
  id: string;
  navn: string | null;
  firma: string | null;
  telefon: string;
  orgnr: string | null;
  antallForsok: number;
  sisteUtfall: string | null;
  data: Record<string, unknown>;
}
interface Tall {
  samtaler: number;
  svar: number;
  moter: number;
}

// pause: ingen kandidat. henter: venter på neste. ringer: det ringer hos kandidaten.
// samtale: kandidaten har svart. etter: linjen er lukket, utfallet mangler.
type Fase = "pause" | "henter" | "ringer" | "samtale" | "etter";

const UTFALL = [
  { id: "snakket_med", navn: "Snakket med" },
  { id: "mote_booket", navn: "Møte booket" },
  { id: "ring_tilbake", navn: "Ring tilbake" },
  { id: "ikke_svar", navn: "Ikke svar" },
  { id: "nei_takk", navn: "Nei takk" },
  { id: "feil_nummer", navn: "Feil nummer" },
] as const;
type UtfallId = (typeof UTFALL)[number]["id"];

const SLUTT: Record<string, string> = {
  opptatt: "Opptatt",
  ikke_svar: "Ikke svar",
  feilet: "Samtalen feilet",
  avsluttet: "Samtalen er avsluttet",
};

const felt = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:focus:border-neutral-100";
const hovedknapp = "rounded-lg bg-neutral-900 px-5 py-3 font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900";
const biknapp = "rounded-lg border border-neutral-300 px-4 py-2.5 font-medium disabled:opacity-40 dark:border-neutral-700";

function klokke(sekunder: number) {
  return `${Math.floor(sekunder / 60)}:${String(sekunder % 60).padStart(2, "0")}`;
}

function visNummer(telefon: string) {
  const m = telefon.match(/^\+47(\d{3})(\d{2})(\d{3})$/);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : telefon;
}

export default function Ringemodus() {
  const router = useRouter();
  const [meg, setMeg] = useState<Meg | null>(null);
  const [tall, setTall] = useState<Tall>({ samtaler: 0, svar: 0, moter: 0 });
  const [listeId, setListeId] = useState("");
  const [fase, setFase] = useState<Fase>("pause");
  const [kandidat, setKandidat] = useState<Kandidat | null>(null);
  const [slutt, setSlutt] = useState<string | null>(null);
  const [sekunder, setSekunder] = useState(0);
  const [dempet, setDempet] = useState(false);
  const [pauseEtter, setPauseEtter] = useState(false);
  const [valgt, setValgt] = useState<UtfallId | null>(null);
  const [notat, setNotat] = useState("");
  const [tid, setTid] = useState("");
  const [lagrer, setLagrer] = useState(false);
  const [melding, setMelding] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);

  const telefon = useRef<Device | null>(null);
  const samtale = useRef<Call | null>(null);

  const haandter = useCallback(
    (e: unknown) => {
      if (e instanceof IkkeInnlogget) router.replace("/logg-inn");
      else setFeil(e instanceof Error ? e.message : "Noe gikk galt.");
    },
    [router],
  );

  const hentTall = useCallback(async () => {
    const { rader } = await api<{ rader: Tall[] }>("/api/app/statistikk?mine=1");
    setTall({
      samtaler: rader.reduce((s, r) => s + r.samtaler, 0),
      svar: rader.reduce((s, r) => s + r.svar, 0),
      moter: rader.reduce((s, r) => s + r.moter, 0),
    });
  }, []);

  const hentMeg = useCallback(async () => {
    const svar = await api<Meg>("/api/app/meg");
    setMeg(svar);
    setListeId((id) => id || svar.ringelister[0]?.id || "");
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await hentMeg();
        await hentTall();
      } catch (e) {
        haandter(e);
      }
    })();
    return () => {
      telefon.current?.destroy();
      telefon.current = null;
    };
  }, [hentMeg, hentTall, haandter]);

  /** Kobler nettleseren til som telefon. Gjøres en gang per økt. */
  async function kobleTil(): Promise<Device> {
    if (telefon.current) return telefon.current;
    const hentToken = async () => (await api<{ token: string }>("/api/app/telefon/token", { method: "POST" })).token;
    const { Device } = await import("@twilio/voice-sdk");
    const enhet = new Device(await hentToken(), { closeProtection: true });
    enhet.on("tokenWillExpire", () => hentToken().then((t) => enhet.updateToken(t)).catch(haandter));
    enhet.on("error", (e: { code?: number }) =>
      setFeil(`Telefonfeil${e.code ? ` (kode ${e.code})` : ""}. Sjekk nettforbindelsen og mikrofonen.`),
    );
    telefon.current = enhet;
    return enhet;
  }

  function nullstillSkjema() {
    setValgt(null);
    setNotat("");
    setTid("");
    setSlutt(null);
    setSekunder(0);
    setDempet(false);
  }

  async function ringNeste() {
    setFeil(null);
    setMelding(null);
    setFase("henter");
    nullstillSkjema();
    setKandidat(null);
    try {
      const enhet = await kobleTil();
      const svar = await api<{ kandidat: Kandidat | null; grunn: string | null }>("/api/app/ko/neste", {
        body: { ringelisteId: listeId },
      });
      if (!svar.kandidat) {
        setMelding(svar.grunn);
        setFase("pause");
        return;
      }
      setKandidat(svar.kandidat);
      // Gi opp hvis telefonitjenesten ikke svarer, så selgeren ikke blir stående fast.
      const linje = await Promise.race([
        enhet.connect({ params: { kandidatId: svar.kandidat.id } }),
        new Promise<never>((_, avvis) =>
          setTimeout(() => avvis(new Error("Fikk ikke kontakt med telefonitjenesten. Sjekk nettforbindelsen og prøv igjen.")), 15000),
        ),
      ]);
      samtale.current = linje;
      const lukket = () => {
        if (samtale.current !== linje) return;
        samtale.current = null;
        setFase((f) => (f === "ringer" || f === "samtale" ? "etter" : f));
      };
      linje.on("disconnect", lukket);
      linje.on("cancel", lukket);
      linje.on("error", lukket);
      setFase("ringer");
    } catch (e) {
      // Samtalen kom aldri i gang. Slipp kandidaten tilbake i køen.
      await api("/api/app/ko/slipp", { method: "POST" }).catch(() => {});
      setKandidat(null);
      setFase("pause");
      if (e instanceof Error && /permission|notallowed|microphone/i.test(e.name + e.message)) {
        setFeil("Nettleseren får ikke bruke mikrofonen. Gi tilgang til mikrofonen og prøv igjen.");
      } else haandter(e);
    }
  }

  // Følger samtalen mens den pågår: har kandidaten svart, eller er den over?
  useEffect(() => {
    if (!kandidat || (fase !== "ringer" && fase !== "samtale" && fase !== "etter") || slutt) return;
    const id = setInterval(async () => {
      try {
        const { samtale: s } = await api<{ samtale: { status: string } | null }>(`/api/app/samtale?kandidatId=${kandidat.id}`);
        if (!s) return;
        if (s.status === "besvart") setFase((f) => (f === "ringer" ? "samtale" : f));
        else if (s.status in SLUTT) {
          setSlutt(SLUTT[s.status]);
          setValgt((v) => v ?? (s.status === "ikke_svar" || s.status === "opptatt" ? "ikke_svar" : null));
        }
      } catch {}
    }, 1500);
    return () => clearInterval(id);
  }, [kandidat, fase, slutt]);

  // Samtaletid
  useEffect(() => {
    if (fase !== "samtale") return;
    const id = setInterval(() => setSekunder((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [fase]);

  // Hurtigtaster 1 til 6 velger utfall
  useEffect(() => {
    if (!kandidat) return;
    const tast = (e: KeyboardEvent) => {
      const maal = e.target as HTMLElement;
      if (maal.closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
      const u = UTFALL[Number(e.key) - 1];
      if (u) setValgt(u.id);
    };
    window.addEventListener("keydown", tast);
    return () => window.removeEventListener("keydown", tast);
  }, [kandidat]);

  function leggPaa() {
    samtale.current?.disconnect();
  }

  function demp() {
    samtale.current?.mute(!dempet);
    setDempet(!dempet);
  }

  async function lagreUtfall(e: React.FormEvent) {
    e.preventDefault();
    if (!kandidat || !valgt) return;
    setFeil(null);
    setLagrer(true);
    try {
      await api("/api/app/utfall", {
        body: {
          kandidatId: kandidat.id,
          utfall: valgt,
          notat,
          ringTilbakeTid: valgt === "ring_tilbake" && tid ? new Date(tid).toISOString() : null,
          moteTid: valgt === "mote_booket" && tid ? new Date(tid).toISOString() : null,
        },
      });
      // Serveren legger på samtalen når utfallet er lagret. Lukk også linjen her.
      samtale.current?.disconnect();
      samtale.current = null;
      hentTall().catch(() => {});
      if (pauseEtter) {
        setPauseEtter(false);
        setKandidat(null);
        nullstillSkjema();
        setFase("pause");
        hentMeg().catch(() => {});
      } else {
        await ringNeste();
      }
    } catch (e) {
      haandter(e);
    } finally {
      setLagrer(false);
    }
  }

  async function loggUt() {
    telefon.current?.destroy();
    await api("/api/app/ko/slipp", { method: "POST" }).catch(() => {});
    await supabase().auth.signOut();
    router.replace("/logg-inn");
  }

  if (!meg) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-6">
        {feil ? <p role="alert" className="text-red-600 dark:text-red-400">{feil}</p> : <p className="text-neutral-500">Laster</p>}
      </main>
    );
  }

  const status =
    fase === "henter" ? "Henter neste" : fase === "ringer" ? "Ringer" : fase === "samtale" ? `I samtale ${klokke(sekunder)}` : (slutt ?? "Linjen er lukket");
  const linjeAapen = fase === "ringer" || fase === "samtale";
  const kreverTid = valgt === "ring_tilbake";
  const ekstra = kandidat ? Object.entries(kandidat.data).filter(([, v]) => typeof v === "string" || typeof v === "number") : [];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-5 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">{meg.kunde.navn}</p>
          <p className="font-semibold">{meg.bruker.navn}</p>
        </div>
        <nav className="flex items-center gap-4 text-sm">
          {meg.bruker.rolle === "admin" && <Link className="underline" href="/admin">Oppsett</Link>}
          <button className="underline" onClick={loggUt}>Logg ut</button>
        </nav>
      </header>

      <dl className="grid grid-cols-3 gap-3">
        {[
          ["Samtaler i dag", tall.samtaler],
          ["Svar", tall.svar],
          ["Møter booket", tall.moter],
        ].map(([navn, verdi]) => (
          <div key={navn} className="rounded-xl border border-neutral-200 px-4 py-3 dark:border-neutral-800">
            <dt className="text-xs text-neutral-500">{navn}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{verdi}</dd>
          </div>
        ))}
      </dl>

      {feil && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{feil}</p>}

      {fase === "pause" && (
        <section className="flex flex-col gap-4 rounded-2xl border border-neutral-200 p-6 dark:border-neutral-800">
          <h1 className="text-2xl font-semibold tracking-tight">Klar til å ringe</h1>
          {melding && <p role="status" className="text-neutral-600 dark:text-neutral-400">{melding}</p>}
          {!meg.ringetid.tillatt && <p className="text-neutral-600 dark:text-neutral-400">{meg.ringetid.grunn}</p>}
          {meg.ringelister.length ? (
            <>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Ringeliste
                <select className={felt} value={listeId} onChange={(e) => setListeId(e.target.value)}>
                  {meg.ringelister.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.navn} ({l.iKo} i kø)
                    </option>
                  ))}
                </select>
              </label>
              <button className={hovedknapp} disabled={!listeId || !meg.ringetid.tillatt} onClick={ringNeste}>
                Start ringing
              </button>
              <p className="text-sm text-neutral-500">
                Dialeren ringer neste kandidat automatisk hver gang du lagrer et utfall. Bruk headset.
              </p>
            </>
          ) : (
            <p className="text-neutral-600 dark:text-neutral-400">Det finnes ingen ringelister ennå. De kommer fra CRM-en.</p>
          )}
        </section>
      )}

      {fase !== "pause" && (
        <section className="flex flex-col gap-5 rounded-2xl border border-neutral-200 p-6 dark:border-neutral-800">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p aria-live="polite" className="flex items-center gap-2 text-sm font-medium">
                <span
                  className={`inline-block size-2.5 rounded-full ${
                    fase === "samtale" ? "bg-green-500" : linjeAapen || fase === "henter" ? "animate-pulse bg-amber-500" : "bg-neutral-400"
                  }`}
                />
                {status}
              </p>
              <h1 className="mt-2 truncate text-2xl font-semibold tracking-tight">
                {kandidat ? (kandidat.navn ?? kandidat.firma ?? "Uten navn") : "Vent litt"}
              </h1>
              {kandidat && (
                <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                  {[kandidat.navn && kandidat.firma, visNummer(kandidat.telefon), kandidat.orgnr && `Org.nr. ${kandidat.orgnr}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {kandidat && kandidat.antallForsok > 0 && (
                <p className="mt-1 text-sm text-neutral-500">
                  Ringt {kandidat.antallForsok} {kandidat.antallForsok === 1 ? "gang" : "ganger"} før
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <button className={biknapp} disabled={!linjeAapen} aria-pressed={dempet} onClick={demp}>
                {dempet ? "Slå på mikrofon" : "Demp"}
              </button>
              <button className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white disabled:opacity-40" disabled={!linjeAapen} onClick={leggPaa}>
                Legg på
              </button>
            </div>
          </div>

          {ekstra.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {ekstra.map(([navn, verdi]) => (
                <div key={navn} className="contents">
                  <dt className="text-neutral-500">{navn}</dt>
                  <dd className="break-words">{String(verdi)}</dd>
                </div>
              ))}
            </dl>
          )}

          {kandidat && (
            <form onSubmit={lagreUtfall} className="flex flex-col gap-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Utfall</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {UTFALL.map((u, i) => (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={valgt === u.id}
                      onClick={() => setValgt(u.id)}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left font-medium ${
                        valgt === u.id
                          ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                          : "border-neutral-300 dark:border-neutral-700"
                      }`}
                    >
                      {u.navn}
                      <kbd className="text-xs opacity-50">{i + 1}</kbd>
                    </button>
                  ))}
                </div>
              </fieldset>
              {(valgt === "ring_tilbake" || valgt === "mote_booket") && (
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  {kreverTid ? "Ring tilbake" : "Tidspunkt for møtet (valgfritt)"}
                  <input className={felt} type="datetime-local" required={kreverTid} value={tid} onChange={(e) => setTid(e.target.value)} />
                </label>
              )}
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Notat
                <textarea className={felt} rows={2} value={notat} onChange={(e) => setNotat(e.target.value)} />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4" checked={pauseEtter} onChange={(e) => setPauseEtter(e.target.checked)} />
                  Ta pause etter denne
                </label>
                <button className={hovedknapp} disabled={!valgt || lagrer || fase === "henter"}>
                  {lagrer ? "Lagrer" : pauseEtter ? "Lagre og ta pause" : "Lagre og ring neste"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
