"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IkkeInnlogget } from "@/lib/klient/api";
import { startRingetone } from "@/lib/klient/ringetone";
import type { Innringing, Kandidat, Kilde, Ko, Linje, Logg, Meg, Tall, UtfallId } from "./kilde";
import Motevelger from "./motevelger";

// pause: ingen kandidat. henter: venter på neste. ringer: det ringer hos kandidaten.
// samtale: kandidaten har svart. etter: linjen er lukket, utfallet mangler.
// nedtelling: utfallet er lagret, neste ringes om noen sekunder.
type Fase = "pause" | "henter" | "ringer" | "samtale" | "etter" | "nedtelling";

const UTFALL: { id: UtfallId; navn: string; prikk: string; valgt: string }[] = [
  { id: "mote_booket", navn: "Møte booket", prikk: "bg-emerald-500", valgt: "border-emerald-600 bg-emerald-600 text-white" },
  { id: "snakket_med", navn: "Snakket med", prikk: "bg-sky-500", valgt: "border-sky-600 bg-sky-600 text-white" },
  { id: "ring_tilbake", navn: "Ring tilbake", prikk: "bg-amber-500", valgt: "border-amber-500 bg-amber-500 text-black" },
  { id: "ikke_svar", navn: "Ikke svar", prikk: "bg-slate-400", valgt: "border-slate-700 bg-slate-700 text-white" },
  { id: "nei_takk", navn: "Nei takk", prikk: "bg-rose-500", valgt: "border-rose-600 bg-rose-600 text-white" },
  { id: "feil_nummer", navn: "Feil nummer", prikk: "bg-zinc-800", valgt: "border-zinc-900 bg-zinc-900 text-white" },
];
const UTFALL_NAVN = Object.fromEntries(UTFALL.map((u) => [u.id, u])) as Record<UtfallId, (typeof UTFALL)[number]>;

const TEAM: Record<Logg["team"][number]["status"], { navn: string; prikk: string }> = {
  samtale: { navn: "I samtale", prikk: "bg-emerald-500" },
  ringer: { navn: "Venter på svar", prikk: "bg-amber-400" },
  etterarbeid: { navn: "Registrerer utfall", prikk: "bg-sky-500" },
  ledig: { navn: "Ledig", prikk: "bg-emerald-300" },
  borte: { navn: "Ikke pålogget", prikk: "bg-slate-300" },
};

const SLUTT: Record<string, string> = {
  opptatt: "Opptatt",
  ikke_svar: "Ikke svar",
  feilet: "Samtalen feilet",
  avsluttet: "Samtalen er over",
};

const TASTER = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const NEDTELLING = 3;
const LISTE_NOKKEL = "dialer-liste";
const feltFra = (data: Record<string, unknown> | undefined) =>
  Object.entries(data ?? {}).filter(([, v]) => typeof v === "string" || typeof v === "number") as [string, string | number][];

/** Ekstra opplysninger fra CRM-et. Nettadresser blir lenker, og {selger} byttes med selgerens kode. */
function Ekstrafelt({ felt, selgerKode }: { felt: [string, unknown][]; selgerKode: string }) {
  if (!felt.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-slate-200 p-5 sm:grid-cols-3">
      {felt.map(([navn, verdi]) => (
        <div key={navn} className="min-w-0">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{navn}</dt>
          <dd className="mt-0.5 break-words font-medium">
            {erLenke(verdi) ? (
              <a
                href={String(verdi).replaceAll("{selger}", encodeURIComponent(selgerKode))}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0b6b4f] underline decoration-[#0b6b4f]/40 underline-offset-2 hover:decoration-[#0b6b4f]"
              >
                {lenketekst(String(verdi))}
              </a>
            ) : (
              String(verdi)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const erLenke = (v: unknown) => typeof v === "string" && /^https:\/\/[^\s]+$/.test(v);
/** Viser bare domenet for en lenke, eller "Åpne" når adressen er lang og har parametere. */
const lenketekst = (v: string) => {
  try {
    const u = new URL(v);
    return u.search || u.pathname.length > 1 ? "Åpne" : u.hostname.replace(/^www\./, "");
  } catch {
    return "Åpne";
  }
};
const GRUPPE_NOKKEL = "dialer-gruppe";
const EN_OG_EN_NOKKEL = "dialer-en-og-en";
const stor = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const klokke = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function visNummer(telefon: string) {
  const m = telefon.match(/^\+47(\d{3})(\d{2})(\d{3})$/);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : telefon;
}

function varighet(sekunder: number) {
  const t = Math.floor(sekunder / 3600);
  const m = Math.floor((sekunder % 3600) / 60);
  return t ? `${t} t ${m} min` : `${m} min`;
}

const datoTid = new Intl.DateTimeFormat("nb-NO", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Verdi til et datetime-local-felt, i nettleserens tidssone. */
function tilFelt(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function hurtigtider(): { navn: string; verdi: string }[] {
  const naa = new Date();
  const omTimer = (t: number) => new Date(naa.getTime() + t * 3600_000);
  const dag = (dager: number, time: number) => {
    const d = new Date(naa);
    d.setDate(d.getDate() + dager);
    d.setHours(time, 0, 0, 0);
    return d;
  };
  return [
    { navn: "Om 1 time", verdi: tilFelt(omTimer(1)) },
    { navn: "I morgen 09:00", verdi: tilFelt(dag(1, 9)) },
    { navn: "I morgen 13:00", verdi: tilFelt(dag(1, 13)) },
    { navn: "Om 1 uke", verdi: tilFelt(dag(7, 9)) },
  ];
}

function Ikon({ navn, className = "size-6" }: { navn: "telefon" | "leggpaa" | "mikrofon" | "dempet" | "tastatur" | "pause"; className?: string }) {
  const stier = {
    telefon: <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" fill="currentColor" />,
    leggpaa: <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1a1 1 0 0 1-.56.9c-.98.49-1.87 1.12-2.66 1.85a1 1 0 0 1-1.4-.02L.3 13.07a1 1 0 0 1 0-1.41A16.9 16.9 0 0 1 12 7c4.54 0 8.66 1.78 11.7 4.66a1 1 0 0 1 0 1.41l-2.48 2.48a1 1 0 0 1-1.4.02 11.6 11.6 0 0 0-2.66-1.85 1 1 0 0 1-.56-.9v-3.1A15.5 15.5 0 0 0 12 9z" fill="currentColor" />,
    mikrofon: <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12z" fill="currentColor" />,
    dempet: <path d="M3.3 2 2 3.3l7 7V12a3 3 0 0 0 4.3 2.7l1.5 1.5A5 5 0 0 1 7 12H5a7 7 0 0 0 6 6.92V22h2v-3.08a6.9 6.9 0 0 0 3.2-1.3l4.5 4.4 1.3-1.3zM15 6a3 3 0 0 0-5.9-.8L15 11.1zm4 6h-2c0 .5-.08 1-.2 1.4l1.5 1.6c.45-.9.7-1.9.7-3z" fill="currentColor" />,
    tastatur: <path d="M5 3h3v3H5zm5.5 0h3v3h-3zM16 3h3v3h-3zM5 8.5h3v3H5zm5.5 0h3v3h-3zm5.5 0h3v3h-3zM5 14h3v3H5zm5.5 0h3v3h-3zm5.5 0h3v3h-3zm-5.5 5.5h3v2.5h-3z" fill="currentColor" />,
    pause: <path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z" fill="currentColor" />,
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {stier[navn]}
    </svg>
  );
}

/** Gjør en feil om til en tekst selgeren kan lese opp for den som feilsøker. */
function beskrivFeil(e: unknown): string {
  const f = (e ?? {}) as { message?: unknown; code?: unknown; name?: unknown };
  const melding = typeof f.message === "string" && f.message ? f.message : null;
  const kode = f.code ?? f.name;
  if (melding) return kode ? `${melding} (${String(kode)})` : melding;
  return `Noe gikk galt${kode ? ` (${String(kode)})` : typeof e === "string" ? `: ${e}` : ""}.`;
}

export default function Ringemodus({ kilde }: { kilde: Kilde }) {
  const router = useRouter();
  const [meg, setMeg] = useState<Meg | null>(null);
  const [tall, setTall] = useState<Tall>({ samtaler: 0, svar: 0, moter: 0, ringetidSekunder: 0 });
  const [ko, setKo] = useState<Ko | null>(null);
  const [listeId, setListeId] = useState("");
  const [fase, setFase] = useState<Fase>("pause");
  const [kandidat, setKandidat] = useState<Kandidat | null>(null);
  const [slutt, setSlutt] = useState<string | null>(null);
  const [sekunder, setSekunder] = useState(0);
  const [teller, setTeller] = useState(NEDTELLING);
  const [dempet, setDempet] = useState(false);
  const [visTaster, setVisTaster] = useState(false);
  const [pauseEtter, setPauseEtter] = useState(false);
  // En og en: stopper etter hver samtale, så selgeren kan se på neste bedrift før den ringes.
  const [enOgEn, setEnOgEn] = useState(false);
  const [valgt, setValgt] = useState<UtfallId | null>(null);
  const [notat, setNotat] = useState("");
  const [tid, setTid] = useState("");
  const [mote, setMote] = useState({ kontaktperson: "", epost: "", mobil: "", motetype: "video" as "video" | "telefon" | "fysisk" });
  const [lagrer, setLagrer] = useState(false);
  const [melding, setMelding] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);

  // Vist inne i et annet system: vertssiden har egen topplinje og egne tall.
  const innebygd = useSyncExternalStore(
    () => () => {},
    () => window.parent !== window,
    () => false,
  );
  // Dagsmålet kan sendes med i adressen fra vertssiden: /ring?maal=40
  const maal = useSyncExternalStore(
    () => () => {},
    () => Number(new URLSearchParams(window.location.search).get("maal")) || 0,
    () => 0,
  );
  const rot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rot.current;
    if (!innebygd || !el) return;
    // Gjennomsiktig bakgrunn, så panelet står rett på vertssidens flate.
    document.documentElement.style.colorScheme = "light";
    document.body.style.background = "transparent";
    // Høyden meldes til vertssiden, så rammen kan følge innholdet.
    const meld = () => window.parent.postMessage({ kilde: "dialer", type: "hoyde", hoyde: Math.ceil(el.getBoundingClientRect().height) }, "*");
    const observator = new ResizeObserver(meld);
    observator.observe(el);
    meld();
    return () => observator.disconnect();
  });

  const [innringing, setInnringing] = useState<Innringing | null>(null);
  const [logg, setLogg] = useState<Logg | null>(null);
  const [bareMine, setBareMine] = useState(false);
  // Bransjen selgeren jobber i. null betyr hele køen. Ref-en leses av oppdatering og ringing.
  const [gruppe, setGruppe] = useState<string | null>(null);
  const gruppeRef = useRef<string | null>(null);
  const faseNaa = useRef<Fase>("pause");
  useEffect(() => {
    faseNaa.current = fase;
  }, [fase]);

  const linje = useRef<Linje | null>(null);
  const skjema = useRef<HTMLFormElement>(null);
  // Når samtalen er over, skal utfallene være det selgeren ser. På mobil ligger de ellers under skjermkanten.
  useEffect(() => {
    if (fase === "etter") skjema.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [fase]);

  const haandter = useCallback(
    (e: unknown) => {
      if (e instanceof IkkeInnlogget) router.replace("/logg-inn");
      else setFeil(beskrivFeil(e));
    },
    [router],
  );

  const oppdater = useCallback(
    async (liste: string) => {
      const [nyeTall, nyKo, nyLogg] = await Promise.all([kilde.tall(), liste ? kilde.ko(liste, gruppeRef.current) : null, kilde.logg ? kilde.logg().catch(() => null) : null]);
      setTall(nyeTall);
      setKo(nyKo);
      if (nyLogg) setLogg(nyLogg);
    },
    [kilde],
  );

  // Første lasting
  useEffect(() => {
    (async () => {
      try {
        const svar = await kilde.meg();
        // Husk listen selgeren jobbet i sist, så et listevalg ikke nullstilles ved ny lasting.
        let husket: string | null = null;
        try {
          husket = localStorage.getItem(LISTE_NOKKEL);
          gruppeRef.current = localStorage.getItem(GRUPPE_NOKKEL);
          setEnOgEn(localStorage.getItem(EN_OG_EN_NOKKEL) === "1");
          setGruppe(gruppeRef.current);
        } catch {}
        const liste = svar.ringelister.find((l) => l.id === husket)?.id ?? svar.ringelister[0]?.id ?? "";
        setMeg(svar);
        setListeId(liste);
        await oppdater(liste);
      } catch (e) {
        haandter(e);
      }
    })();
    return () => kilde.avslutt();
  }, [kilde, oppdater, haandter]);

  function nullstill() {
    setValgt(null);
    setNotat("");
    setMote({ kontaktperson: "", epost: "", mobil: "", motetype: "video" });
    setTid("");
    setSlutt(null);
    setSekunder(0);
    setDempet(false);
    setVisTaster(false);
  }

  function tilPause(tekst: string | null = null) {
    setKandidat(null);
    nullstill();
    setMelding(tekst);
    setFase("pause");
  }

  const ringOpp = useCallback(async (bestemt?: string) => {
    setFeil(null);
    setMelding(null);
    setFase("henter");
    setKandidat(null);
    try {
      const svar = bestemt && kilde.hent ? await kilde.hent(bestemt) : await kilde.neste(listeId, gruppeRef.current);
      if (!svar.kandidat) {
        setMelding(svar.grunn);
        setFase("pause");
        return;
      }
      setKandidat(svar.kandidat);
      oppdater(listeId).catch(() => {});
      const ny = await kilde.ring(svar.kandidat.id);
      linje.current = ny;
      ny.naarLukket(() => {
        if (linje.current !== ny) return;
        linje.current = null;
        setFase((f) => (f === "ringer" || f === "samtale" ? "etter" : f));
        oppdater(listeId).catch(() => {});
      });
      setFase("ringer");
    } catch (e) {
      // Samtalen kom aldri i gang. Slipp kandidaten tilbake i køen.
      await kilde.slipp().catch(() => {});
      setKandidat(null);
      setFase("pause");
      oppdater(listeId).catch(() => {});
      console.error("Kunne ikke starte samtalen", e);
      if (e instanceof Error && /permission|notallowed|microphone/i.test(e.name + e.message)) {
        setFeil("Nettleseren får ikke bruke mikrofonen. Gi tilgang til mikrofonen og prøv igjen.");
      } else haandter(e);
    }
  }, [kilde, listeId, oppdater, haandter]);
  const ringNeste = useCallback(() => ringOpp(), [ringOpp]);

  // Køen, loggen og teamet endrer seg når kollegene ringer. Hold dem ferske.
  useEffect(() => {
    if (!listeId) return;
    const id = setInterval(() => oppdater(listeId).catch(() => {}), 20_000);
    return () => clearInterval(id);
  }, [listeId, oppdater]);

  // Følger samtalen: har kandidaten svart, eller er den over?
  useEffect(() => {
    if (!kandidat || (fase !== "ringer" && fase !== "samtale" && fase !== "etter") || slutt) return;
    const id = setInterval(async () => {
      try {
        const status = await kilde.status(kandidat.id);
        if (status === "besvart") {
          if (fase === "ringer") oppdater(listeId).catch(() => {});
          setFase((f) => (f === "ringer" ? "samtale" : f));
        }
        else if (status && status in SLUTT) {
          setSlutt(SLUTT[status]);
          setValgt((v) => v ?? (status === "ikke_svar" || status === "opptatt" ? "ikke_svar" : null));
        }
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [kilde, kandidat, fase, slutt, oppdater, listeId]);

  // En kunde ringer tilbake. Er selgeren opptatt, avvises samtalen her, og
  // serveren setter den over til reservenummeret eller legger kunden først i køen.
  useEffect(() => {
    if (!kilde.lyttInnkommende) return;
    kilde
      .lyttInnkommende((ny) => {
        // Opptatt betyr at selgeren sitter i en samtale. Etterarbeid etter en samtale teller ikke:
        // ofte er det nettopp den kunden som ringer tilbake.
        if (faseNaa.current === "henter" || faseNaa.current === "ringer" || faseNaa.current === "samtale") {
          ny.avvis();
          return;
        }
        ny.naarBorte(() => setInnringing((n) => (n === ny ? null : n)));
        if (faseNaa.current === "nedtelling") setFase("pause"); // stopper nedtellingen til neste samtale
        setInnringing(ny);
      })
      .catch(() => {});
  }, [kilde]);

  async function svarInnringing() {
    const inn = innringing;
    if (!inn) return;
    setFeil(null);
    setMelding(null);
    try {
      const { linje: ny, kandidat: kjent } = await inn.svar();
      setInnringing(null);
      nullstill();
      linje.current = ny;
      setKandidat(kjent);
      setFase("samtale");
      ny.naarLukket(() => {
        if (linje.current !== ny) return;
        linje.current = null;
        if (kjent) setFase((f) => (f === "samtale" ? "etter" : f));
        else tilPause("Samtalen er over.");
        oppdater(listeId).catch(() => {});
      });
    } catch (e) {
      setInnringing(null);
      haandter(e);
    }
  }

  // Summetone mens det ringer, så det ikke er stille i headsettet.
  useEffect(() => {
    if (fase !== "ringer" || kilde.demo) return;
    return startRingetone();
  }, [fase, kilde.demo]);

  // Samtaletid
  useEffect(() => {
    if (fase !== "samtale") return;
    const id = setInterval(() => setSekunder((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [fase]);

  // Nedtelling til neste samtale
  useEffect(() => {
    if (fase !== "nedtelling") return;
    if (teller <= 0) {
      const id = setTimeout(ringNeste, 0);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setTeller((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [fase, teller, ringNeste]);

  const leggPaa = useCallback(() => linje.current?.leggPaa(), []);

  const demp = useCallback(() => {
    setDempet((d) => {
      linje.current?.demp(!d);
      return !d;
    });
  }, []);

  // Hurtigtaster: 1 til 6 velger utfall, Enter lagrer, M demper, L legger på
  useEffect(() => {
    const tast = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const iFelt = (e.target as HTMLElement).closest("input, textarea, select");
      if (iFelt || !kandidat) return;
      const u = UTFALL[Number(e.key) - 1];
      if (u) setValgt(u.id);
      else if (e.key === "Enter") skjema.current?.requestSubmit();
      else if (e.key.toLowerCase() === "m") demp();
      else if (e.key.toLowerCase() === "l") leggPaa();
    };
    window.addEventListener("keydown", tast);
    return () => window.removeEventListener("keydown", tast);
  }, [kandidat, demp, leggPaa]);

  async function lagreUtfall(e: React.FormEvent) {
    e.preventDefault();
    if (!kandidat || !valgt || lagrer) return;
    if (valgt === "ring_tilbake" && !tid) {
      setFeil("Velg når kandidaten skal ringes tilbake.");
      return;
    }
    const kontaktperson = mote.kontaktperson.trim() || kandidat.navn || "";
    if (valgt === "mote_booket" && (!tid || !kontaktperson || !mote.epost.trim())) {
      setFeil("Fyll ut tidspunkt, kontaktperson og e-post for møtet.");
      return;
    }
    setFeil(null);
    setLagrer(true);
    try {
      const advarsel = await kilde.utfall({
        kandidatId: kandidat.id,
        utfall: valgt,
        notat,
        ringTilbakeTid: valgt === "ring_tilbake" ? new Date(tid).toISOString() : null,
        moteTid: valgt === "mote_booket" && tid ? new Date(tid).toISOString() : null,
        ...(valgt === "mote_booket"
          ? { mote: { kontaktperson, epost: mote.epost.trim(), mobil: mote.mobil.trim() || kandidat.telefon, motetype: mote.motetype } }
          : {}),
      });
      if (advarsel) setFeil(advarsel);
      // Serveren legger på samtalen når utfallet er lagret. Lukk også linjen her.
      const aapen = linje.current;
      linje.current = null;
      aapen?.leggPaa();
      oppdater(listeId).catch(() => {});
      if (pauseEtter || enOgEn) {
        setPauseEtter(false);
        tilPause();
      } else {
        setKandidat(null);
        nullstill();
        setTeller(NEDTELLING);
        setFase("nedtelling");
      }
    } catch (e) {
      haandter(e);
    } finally {
      setLagrer(false);
    }
  }

  async function loggUt() {
    kilde.avslutt();
    await kilde.loggUt();
    router.replace(kilde.demo ? "/" : "/logg-inn");
  }

  if (!meg) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f2f4f3] px-6 text-slate-900">
        {feil ? <p role="alert" className="text-red-700">{feil}</p> : <p className="text-slate-500">Laster</p>}
      </main>
    );
  }

  const linjeAapen = fase === "ringer" || fase === "samtale";
  const iGang = fase !== "pause";
  const svarprosent = tall.samtaler ? Math.round((tall.svar / tall.samtaler) * 100) : 0;
  const ekstra = kandidat ? Object.entries(kandidat.data).filter(([, v]) => typeof v === "string" || typeof v === "number") : [];
  const nesteIKo = ko?.kommende[0] ?? null;
  // {selger} i en lenke fra CRM-et byttes med det som står foran @ i selgerens e-post.
  const selgerKode = (meg?.bruker.epost ?? "").split("@")[0] ?? "";

  const status = {
    pause: { tekst: "Pause", farge: "bg-slate-500" },
    henter: { tekst: "Henter neste", farge: "animate-pulse bg-amber-400" },
    ringer: { tekst: "Ringer", farge: "animate-pulse bg-amber-400" },
    samtale: { tekst: "I samtale", farge: "bg-emerald-400" },
    etter: { tekst: slutt ?? "Etterarbeid", farge: "bg-sky-400" },
    nedtelling: { tekst: "Neste samtale", farge: "animate-pulse bg-emerald-400" },
  }[fase];

  const nokkeltall: [string, string | number][] = [
    ["Samtaler", tall.samtaler],
    ["Svar", tall.svar],
    ["Svarprosent", `${svarprosent} %`],
    ["Møter", tall.moter],
    ["Ringetid", varighet(tall.ringetidSekunder)],
  ];

  return (
    <div ref={rot} className={`flex flex-col text-slate-900 ${innebygd ? "" : "min-h-screen bg-[#f2f4f3]"}`}>
      {kilde.demo && (
        <p className="bg-amber-300 px-4 py-1.5 text-center text-sm font-medium text-black">
          Demo. Alle navn og numre er oppdiktet, og ingen blir ringt.
        </p>
      )}

      {(!innebygd || meg.ringelister.length > 1) && (
      <header className={`flex flex-wrap items-center gap-x-6 gap-y-2 ${innebygd ? "pb-3" : "border-b border-slate-200 bg-white px-4 py-2.5"}`}>
        {!innebygd && (
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-[#0d1b16] text-emerald-400">
            <Ikon navn="telefon" className="size-4" />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">{meg.kunde.navn} Dialer</p>
            <p className="text-xs text-slate-500">{meg.bruker.navn}</p>
          </div>
        </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <span className="text-slate-500">Liste</span>
          <select
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium disabled:bg-slate-100 disabled:text-slate-500"
            value={listeId}
            disabled={iGang}
            onChange={(e) => {
              setListeId(e.target.value);
              gruppeRef.current = null;
              setGruppe(null);
              try {
                localStorage.removeItem(GRUPPE_NOKKEL);
              } catch {}
              try {
                localStorage.setItem(LISTE_NOKKEL, e.target.value);
              } catch {}
              oppdater(e.target.value).catch(haandter);
            }}
          >
            {meg.ringelister.length === 0 && <option value="">Ingen lister</option>}
            {meg.ringelister.map((l) => (
              <option key={l.id} value={l.id}>
                {l.navn}
              </option>
            ))}
          </select>
        </label>

        {!innebygd && (
        <dl className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-1">
          {nokkeltall.map(([navn, verdi]) => (
            <div key={navn} className="leading-tight">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{navn}</dt>
              <dd className="text-base font-semibold tabular-nums">{verdi}</dd>
            </div>
          ))}
        </dl>
        )}

        {!innebygd && (
        <nav className="flex items-center gap-4 text-sm">
          {meg.bruker.rolle === "admin" && <Link className="text-slate-600 underline" href="/admin">Oppsett</Link>}
          <button className="text-slate-600 underline" onClick={loggUt}>
            {kilde.demo ? "Lukk demo" : "Logg ut"}
          </button>
        </nav>
        )}
      </header>
      )}

      {feil && (
        <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {feil}
        </p>
      )}

      {innebygd && (
        <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {nokkeltall.map(([navn, verdi], i) => (
            <div key={navn} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{navn}</dt>
              <dd className="mt-0.5 text-2xl font-semibold tabular-nums">
                {verdi}
                {i === 0 && maal > 0 && <span className="text-base font-medium text-slate-400"> av {maal}</span>}
              </dd>
              {i === 0 && maal > 0 && (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Dagens samtalemål" aria-valuemin={0} aria-valuemax={maal} aria-valuenow={Math.min(tall.samtaler, maal)}>
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (tall.samtaler / maal) * 100)}%` }} />
                </div>
              )}
            </div>
          ))}
        </dl>
      )}

      <main className={`grid flex-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_390px] lg:items-start ${innebygd ? "" : "p-4"}`}>
        {/* Telefon og utfall. Først på mobil, til høyre på stor skjerm. */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:order-3">
          <section aria-label="Telefon" className="rounded-2xl bg-[#0d1b16] p-5 text-white shadow-lg">
            <p aria-live="polite" className="flex items-center gap-2 text-sm font-medium text-white/80">
              <span className={`inline-block size-2.5 rounded-full ${status.farge}`} />
              {status.tekst}
            </p>

            {innringing && (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <p className="text-sm font-medium uppercase tracking-wide text-emerald-400">Innkommende samtale</p>
                <p className="text-2xl font-semibold tabular-nums">{innringing.fra ? visNummer(innringing.fra) : "Ukjent nummer"}</p>
                <div className="flex gap-2">
                  <button className="rounded-full bg-emerald-500 px-6 py-3 font-semibold text-[#0d1b16] hover:bg-emerald-400" onClick={svarInnringing}>
                    Svar
                  </button>
                  <button
                    className="rounded-full bg-white/10 px-6 py-3 font-medium hover:bg-white/20"
                    onClick={() => {
                      innringing.avvis();
                      setInnringing(null);
                    }}
                  >
                    Avvis
                  </button>
                </div>
              </div>
            )}

            {fase === "pause" && !innringing && (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <button
                  onClick={ringNeste}
                  disabled={!listeId || !meg.ringetid.tillatt}
                  aria-label="Start ringing"
                  className="flex size-24 items-center justify-center rounded-full bg-emerald-500 text-[#0d1b16] shadow-[0_0_0_10px_rgba(16,185,129,0.15)] transition hover:bg-emerald-400 disabled:bg-slate-600 disabled:text-slate-400 disabled:shadow-none"
                >
                  <Ikon navn="telefon" className="size-10" />
                </button>
                <div>
                  <p className="text-lg font-semibold">Start ringing</p>
                  <p className="mt-1 text-sm text-white/60">
                    {!meg.ringetid.tillatt
                      ? meg.ringetid.grunn
                      : (melding ?? (ko ? `${ko.klare} klare i køen` : "Velg en ringeliste"))}
                  </p>
                </div>
              </div>
            )}

            {fase === "nedtelling" && (
              <div className="flex flex-col items-center gap-4 py-5 text-center">
                <p className="text-6xl font-semibold tabular-nums">{teller}</p>
                <p className="text-sm text-white/60">
                  {nesteIKo ? `Ringer ${nesteIKo.navn ?? nesteIKo.firma ?? visNummer(nesteIKo.telefon)}` : "Ringer neste i køen"}
                </p>
                <div className="flex gap-2">
                  <button className="rounded-full bg-emerald-500 px-5 py-2.5 font-semibold text-[#0d1b16] hover:bg-emerald-400" onClick={ringNeste}>
                    Ring nå
                  </button>
                  <button className="flex items-center gap-1.5 rounded-full bg-white/10 px-5 py-2.5 font-medium hover:bg-white/20" onClick={() => tilPause()}>
                    <Ikon navn="pause" className="size-4" /> Pause
                  </button>
                </div>
              </div>
            )}

            {(fase === "henter" || fase === "ringer" || fase === "samtale" || fase === "etter") && (
              <div className="flex flex-col items-center gap-1 pt-4 text-center">
                <p className="text-2xl font-semibold tracking-tight tabular-nums">{kandidat ? visNummer(kandidat.telefon) : " "}</p>
                <p className="truncate text-sm text-white/60">{kandidat ? (kandidat.navn ?? kandidat.firma ?? "Uten navn") : "Vent litt"}</p>
                <p className={`my-2 text-5xl font-semibold tabular-nums ${fase === "samtale" ? "text-emerald-400" : "text-white/40"}`}>
                  {klokke(sekunder)}
                </p>
                <div className="flex items-start justify-center gap-5">
                  {[
                    { navn: dempet ? "Dempet" : "Demp", ikon: dempet ? "dempet" : "mikrofon", paa: dempet, klikk: demp },
                    { navn: "Tastatur", ikon: "tastatur", paa: visTaster, klikk: () => setVisTaster((v) => !v) },
                  ].map((k) => (
                    <button key={k.navn} disabled={!linjeAapen} aria-pressed={k.paa} onClick={k.klikk} className="group flex flex-col items-center gap-1.5 text-xs text-white/70 disabled:opacity-35">
                      <span className={`flex size-14 items-center justify-center rounded-full transition ${k.paa ? "bg-white text-[#0d1b16]" : "bg-white/10 group-enabled:group-hover:bg-white/20"}`}>
                        <Ikon navn={k.ikon as "mikrofon"} />
                      </span>
                      {k.navn}
                    </button>
                  ))}
                  <button disabled={!linjeAapen} onClick={leggPaa} className="group flex flex-col items-center gap-1.5 text-xs text-white/70 disabled:opacity-35">
                    <span className="flex size-14 items-center justify-center rounded-full bg-red-500 transition group-enabled:group-hover:bg-red-400">
                      <Ikon navn="leggpaa" />
                    </span>
                    Legg på
                  </button>
                </div>
                {visTaster && linjeAapen && (
                  <div className="mt-4 grid w-full max-w-56 grid-cols-3 gap-2">
                    {TASTER.map((t) => (
                      <button key={t} onClick={() => linje.current?.tast(t)} className="rounded-xl bg-white/10 py-2.5 text-lg font-medium hover:bg-white/20">
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {kandidat && (
            <form ref={skjema} onSubmit={lagreUtfall} className="flex scroll-mt-3 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              {fase === "etter" && !valgt && (
                <p role="status" className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-900">
                  Samtalen er over. Velg utfall og lagre, så går køen videre.
                </p>
              )}
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Utfall</legend>
                <div className="grid grid-cols-2 gap-2">
                  {UTFALL.map((u, i) => (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={valgt === u.id}
                      onClick={() => {
                        if (valgt !== u.id) setTid("");
                        setValgt(u.id);
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${
                        valgt === u.id ? u.valgt : "border-slate-200 bg-slate-50 hover:border-slate-400"
                      }`}
                    >
                      <span className={`size-2.5 shrink-0 rounded-full ${valgt === u.id ? "bg-current" : u.prikk}`} />
                      <span className="flex-1">{u.navn}</span>
                      <kbd className="rounded border border-current/25 px-1.5 text-xs font-medium opacity-60">{i + 1}</kbd>
                    </button>
                  ))}
                </div>
              </fieldset>

              {valgt === "mote_booket" && kandidat && (
                <Motevelger kilde={kilde} kandidatId={kandidat.id} verdi={tid} onVelg={setTid} />
              )}

              {valgt === "ring_tilbake" && (
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Ring tilbake
                    <input
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                      type="datetime-local"
                      value={tid}
                      onChange={(e) => setTid(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {hurtigtider().map((h) => (
                      <button key={h.navn} type="button" onClick={() => setTid(h.verdi)} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:border-slate-500">
                        {h.navn}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {valgt === "mote_booket" && kandidat && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Kontaktperson
                    <input
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                      value={mote.kontaktperson}
                      placeholder={kandidat.navn ?? ""}
                      onChange={(e) => setMote((m) => ({ ...m, kontaktperson: e.target.value }))}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    E-post
                    <input
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                      type="email"
                      value={mote.epost}
                      onChange={(e) => setMote((m) => ({ ...m, epost: e.target.value }))}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Mobil
                    <input
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                      type="tel"
                      value={mote.mobil}
                      placeholder={visNummer(kandidat.telefon)}
                      onChange={(e) => setMote((m) => ({ ...m, mobil: e.target.value }))}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Type møte
                    <select
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                      value={mote.motetype}
                      onChange={(e) => setMote((m) => ({ ...m, motetype: e.target.value as "video" | "telefon" | "fysisk" }))}
                    >
                      <option value="video">Video</option>
                      <option value="telefon">Telefon</option>
                      <option value="fysisk">Fysisk</option>
                    </select>
                  </label>
                </div>
              )}

              <label className="flex flex-col gap-1 text-sm font-medium">
                Notat
                <textarea
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                  rows={2}
                  value={notat}
                  onChange={(e) => setNotat(e.target.value)}
                  placeholder="Hva ble sagt?"
                />
              </label>

              <button
                className="z-10 flex items-center justify-center gap-2 rounded-xl bg-[#0d1b16] px-4 py-3.5 font-semibold text-white transition hover:bg-[#16302a] disabled:bg-slate-300 disabled:text-slate-500 max-lg:sticky max-lg:bottom-3 max-lg:shadow-lg"
                disabled={!valgt || lagrer || fase === "henter"}
              >
                {lagrer ? "Lagrer" : enOgEn ? "Lagre og vis neste" : pauseEtter ? "Lagre og ta pause" : "Lagre og ring neste"}
                <kbd className="rounded border border-white/30 px-1.5 text-xs font-medium opacity-70">Enter</kbd>
              </button>
              {!enOgEn && (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" className="size-4" checked={pauseEtter} onChange={(e) => setPauseEtter(e.target.checked)} />
                  Ta pause etter denne
                </label>
              )}
            </form>
          )}

          <label className="flex items-start gap-2 px-1 text-sm text-slate-600">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={enOgEn}
              onChange={(e) => {
                setEnOgEn(e.target.checked);
                try {
                  if (e.target.checked) localStorage.setItem(EN_OG_EN_NOKKEL, "1");
                  else localStorage.removeItem(EN_OG_EN_NOKKEL);
                } catch {}
              }}
            />
            <span>
              Ring en og en
              <span className="block text-xs text-slate-500">Stopper etter hver samtale og viser neste bedrift før du ringer.</span>
            </span>
          </label>

          <p className="hidden px-1 text-xs text-slate-500 lg:block">
            Hurtigtaster: 1 til 6 velger utfall, Enter lagrer, M demper, L legger på.
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:order-2">
        {/* Kundekort */}
        <section aria-label="Kundekort" className="min-w-0 rounded-2xl border border-slate-200 bg-white">
          {kandidat ? (
            <>
              <div className="border-b border-slate-200 p-5">
                <p className="text-sm font-medium text-slate-500">{kandidat.firma && kandidat.navn ? kandidat.firma : "Kandidat"}</p>
                <h1 className="mt-0.5 text-3xl font-semibold tracking-tight">{kandidat.navn ?? kandidat.firma ?? "Uten navn"}</h1>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold tabular-nums">{visNummer(kandidat.telefon)}</span>
                  {kandidat.orgnr && <span className="rounded-full bg-slate-100 px-3 py-1">Org.nr. {kandidat.orgnr}</span>}
                  <span className="rounded-full bg-slate-100 px-3 py-1">
                    {kandidat.antallForsok === 0 ? "Første forsøk" : `Forsøk ${kandidat.antallForsok + 1}`}
                  </span>
                </div>
              </div>

              <Ekstrafelt felt={ekstra} selgerKode={selgerKode} />

              <div className="p-5">
                <h2 className="text-sm font-semibold">Historikk</h2>
                {kandidat.historikk.length ? (
                  <ol className="mt-3 flex flex-col gap-3">
                    {kandidat.historikk.map((h, i) => (
                      <li key={i} className="flex gap-3 text-sm">
                        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${UTFALL_NAVN[h.utfall]?.prikk ?? "bg-slate-300"}`} />
                        <div className="min-w-0">
                          <p>
                            <span className="font-semibold">{UTFALL_NAVN[h.utfall]?.navn ?? h.utfall}</span>
                            <span className="text-slate-500">
                              {" "}
                              {datoTid.format(new Date(h.tid))}
                              {h.selger && `, ${h.selger}`}
                              {h.varighetSekunder ? `, ${klokke(h.varighetSekunder)}` : ""}
                            </span>
                          </p>
                          {h.notat && <p className="mt-0.5 break-words text-slate-700">{h.notat}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">Ingen tidligere samtaler med denne kandidaten.</p>
                )}
              </div>
            </>
          ) : fase === "pause" && nesteIKo ? (
            <>
              <div className="border-b border-slate-200 p-5">
                <p className="text-sm font-medium text-slate-500">Neste i køen{nesteIKo.firma && nesteIKo.navn ? ` · ${nesteIKo.firma}` : ""}</p>
                <h1 className="mt-0.5 text-3xl font-semibold tracking-tight">{nesteIKo.navn ?? nesteIKo.firma ?? "Uten navn"}</h1>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold tabular-nums">{visNummer(nesteIKo.telefon)}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1">
                    {nesteIKo.ringTilbake ? "Avtalt tilbakeringing" : nesteIKo.antallForsok === 0 ? "Første forsøk" : `Forsøk ${nesteIKo.antallForsok + 1}`}
                  </span>
                </div>
              </div>
              <Ekstrafelt felt={feltFra(nesteIKo.data)} selgerKode={selgerKode} />
              <p className="p-5 text-sm text-slate-500">
                Trykk på den grønne knappen for å starte. Dialeren ringer neste kandidat hver gang du lagrer et utfall. Bruk headset.
              </p>
            </>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center gap-2 p-8 text-center">
              <h1 className="text-xl font-semibold">
                {fase === "pause" ? (ko && !ko.klare ? "Køen er tom" : "Klar når du er") : fase === "nedtelling" ? "Utfallet er lagret" : "Henter neste kandidat"}
              </h1>
              <p className="max-w-sm text-sm text-slate-500">
                {fase === "pause"
                  ? ko && !ko.klare
                    ? "Det er ingen flere å ringe akkurat nå."
                    : "Trykk på den grønne knappen for å starte. Dialeren ringer neste kandidat hver gang du lagrer et utfall. Bruk headset."
                  : "Kundekortet vises her når neste samtale starter."}
              </p>
            </div>
          )}
        </section>

        {logg && (logg.tapte.length > 0 || logg.samtaler.length > 0) && (
          <section aria-label="Logg i dag" className="rounded-2xl border border-slate-200 bg-white">
            {logg.tapte.length > 0 && (
              <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 first:rounded-t-2xl">
                <h2 className="text-sm font-semibold text-amber-900">Må ringes opp igjen</h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {logg.tapte.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t.navn ?? t.firma ?? visNummer(t.telefon)}</span>
                        <span className="block truncate text-xs text-amber-900/80">
                          {[t.navn ? t.firma : null, `Ringte ${datoTid.format(new Date(t.tid))}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <button
                        disabled={fase !== "pause" || !!innringing}
                        onClick={() => ringOpp(t.id)}
                        className="shrink-0 rounded-full bg-[#0d1b16] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40"
                      >
                        Ring opp
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex items-center justify-between px-5 pt-4">
              <h2 className="text-sm font-semibold">Logg i dag</h2>
              <div className="flex rounded-full bg-slate-100 p-0.5 text-xs font-medium">
                {[false, true].map((mine) => (
                  <button
                    key={String(mine)}
                    aria-pressed={bareMine === mine}
                    onClick={() => setBareMine(mine)}
                    className={`rounded-full px-3 py-1 ${bareMine === mine ? "bg-white shadow-sm" : "text-slate-500"}`}
                  >
                    {mine ? "Mine" : "Alle"}
                  </button>
                ))}
              </div>
            </div>
            <ul className="px-5 pb-3 pt-2">
              {logg.samtaler
                .filter((r) => !bareMine || r.min)
                .slice(0, 25)
                .map((r) => {
                  const u = r.utfall ? UTFALL_NAVN[r.utfall] : null;
                  const tekst = u ? u.navn : r.status === "besvart" || r.status === "ringer" || r.status === "startet" ? "Pågår" : r.sekunder > 0 ? "Uten utfall" : (SLUTT[r.status] ?? "Uten utfall");
                  return (
                    <li key={r.id} className="flex items-center gap-3 border-t border-slate-100 py-2 text-sm first:border-t-0">
                      <span className="w-11 shrink-0 tabular-nums text-slate-500">{new Date(r.tid).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" })}</span>
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{r.firma ?? r.navn ?? "Ukjent"}</span>
                        {r.firma && r.navn && <span className="text-slate-500"> · {r.navn}</span>}
                        {r.innkommende && <span className="ml-2 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">Ringte inn</span>}
                      </span>
                      <span className="hidden w-28 shrink-0 truncate text-slate-500 sm:block">{r.selger ?? ""}</span>
                      <span className="flex w-28 shrink-0 items-center gap-1.5">
                        <span className={`size-2 shrink-0 rounded-full ${u ? u.prikk : "bg-slate-300"}`} />
                        <span className="truncate">{tekst}</span>
                      </span>
                      <span className="w-10 shrink-0 text-right tabular-nums text-slate-500">{r.sekunder > 0 ? klokke(r.sekunder) : ""}</span>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}
        </div>

        <div className="flex flex-col gap-4 lg:order-1">
        {/* Kø */}
        <aside aria-label="Kø" className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-baseline justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold">Kø</h2>
            <p className="text-xs text-slate-500">{ko ? `${ko.klare} klare, ${ko.venter} venter` : ""}</p>
          </div>
          {ko?.grupper && ko.grupper.length > 1 && (
            <label className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5 text-sm">
              <span className="text-slate-500">Bransje</span>
              <select
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-medium disabled:bg-slate-100 disabled:text-slate-500"
                value={gruppe ?? "*"}
                disabled={iGang}
                onChange={(e) => {
                  const ny = e.target.value === "*" ? null : e.target.value;
                  gruppeRef.current = ny;
                  setGruppe(ny);
                  try {
                    if (ny === null) localStorage.removeItem(GRUPPE_NOKKEL);
                    else localStorage.setItem(GRUPPE_NOKKEL, ny);
                  } catch {}
                  oppdater(listeId).catch(haandter);
                }}
              >
                <option value="*">Alle ({ko.grupper.reduce((s, g) => s + g.klare, 0)})</option>
                {ko.grupper.map((g) => (
                  <option key={g.navn} value={g.navn}>
                    {g.navn ? stor(g.navn) : "Uten bransje"} ({g.klare})
                  </option>
                ))}
                {gruppe !== null && !ko.grupper.some((g) => g.navn === gruppe) && <option value={gruppe}>{gruppe ? stor(gruppe) : "Uten bransje"} (0)</option>}
              </select>
            </label>
          )}
          {kandidat && (
            <div className="flex items-center gap-3 border-b border-slate-200 bg-emerald-50 px-4 py-2.5">
              <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-white">Nå</span>
              <div className="min-w-0 text-sm">
                <p className="truncate font-semibold">{kandidat.navn ?? kandidat.firma ?? visNummer(kandidat.telefon)}</p>
                {kandidat.navn && kandidat.firma && <p className="truncate text-xs text-slate-600">{kandidat.firma}</p>}
              </div>
            </div>
          )}
          {ko?.kommende.length ? (
            <ol>
              {ko.kommende.map((k, i) => (
                <li key={k.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0">
                  <span className="w-5 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-medium">{k.navn ?? k.firma ?? visNummer(k.telefon)}</p>
                    <p className="truncate text-xs text-slate-500">{k.navn && k.firma ? k.firma : visNummer(k.telefon)}</p>
                  </div>
                  {k.ringTilbake ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">Avtalt</span>
                  ) : k.antallForsok > 0 ? (
                    <span className="shrink-0 text-[11px] text-slate-500">Ringt {k.antallForsok} {k.antallForsok === 1 ? "gang" : "ganger"}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-4 py-6 text-sm text-slate-500">{ko ? "Ingen flere klare i køen." : "Velg en ringeliste."}</p>
          )}
          {ko && (ko.ventende ?? []).length > 0 && (
            <div className="border-t border-slate-200">
              <h3 className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Kommer tilbake</h3>
              <ul className="pb-2">
                {(ko.ventende ?? []).map((t) => (
                  <li key={t.id} className="px-4 py-1.5 text-sm">
                    <p className="truncate font-medium">{t.navn ?? t.firma ?? "Uten navn"}</p>
                    <p className="text-xs tabular-nums text-slate-500">
                      {t.avtalt ? "Avtalt" : `Forsøk ${t.antallForsok + 1}`} · {datoTid.format(new Date(t.tid))}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {logg && logg.team.length > 1 && (
          <aside aria-label="Teamet nå" className="rounded-2xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">Teamet nå</h2>
            <ul className="py-1">
              {logg.team.map((t) => (
                <li key={t.id} className="flex items-center gap-2.5 px-4 py-2 text-sm">
                  <span className={`size-2.5 shrink-0 rounded-full ${TEAM[t.status].prikk}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.navn}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {TEAM[t.status].navn}
                      {t.hvem && t.status !== "ledig" && t.status !== "borte" ? ` · ${t.hvem}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500" title="Samtaler i dag">
                    {t.samtaler}
                  </span>
                </li>
              ))}
            </ul>
          </aside>
        )}
        </div>
      </main>
    </div>
  );
}
