"use client";

// Telefonpanel som legges inn i et annet system med <iframe>. Vertssiden
// bestemmer hvem som ringes og eier utfallet. Panelet eier bare samtalen.
//
// Meldinger inn fra vertssiden (window.postMessage):
//   { kilde: "dialer-vert", type: "ring", eksternId: "..." }
//   { kilde: "dialer-vert", type: "leggPaa" }
// Meldinger ut til vertssiden:
//   { kilde: "dialer", type: "klar", bruker }
//   { kilde: "dialer", type: "status", eksternId, status, sekunder }
//   { kilde: "dialer", type: "avsluttet", eksternId, status, sekunder }
//   { kilde: "dialer", type: "feil", eksternId, melding }

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/klient/api";
import { supabase } from "@/lib/klient/supabase";
import { ekteKilde, type Linje } from "@/app/ring/kilde";

type Fase = "starter" | "klar" | "kobler" | "ringer" | "samtale" | "ferdig" | "feil";

interface Meg {
  bruker: { id: string; navn: string; epost: string };
  kunde: { navn: string; innebygdFra: string[] };
  ringetid: { tillatt: boolean; grunn: string | null };
}

interface Kandidat {
  id: string;
  eksternId: string;
  navn: string | null;
  firma: string | null;
  telefon: string;
}

const SLUTT: Record<string, string> = {
  ikke_svar: "Ingen svarte",
  opptatt: "Opptatt",
  feilet: "Samtalen kom ikke fram",
  avsluttet: "Samtalen er over",
};

/** Sjekker avsenderen mot kundens liste. Støtter jokertegn først i vertsnavnet. */
export function erTillatt(opprinnelse: string, tillatte: string[]): boolean {
  return tillatte.some((t) => {
    const m = t.trim().replace(/\/$/, "");
    if (!m.includes("*.")) return m === opprinnelse;
    const [skjema, vert] = m.split("://*.");
    return !!vert && opprinnelse.startsWith(`${skjema}://`) && opprinnelse.endsWith(`.${vert}`);
  });
}

const klokke = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function beskriv(e: unknown): string {
  const f = (e ?? {}) as { message?: unknown; code?: unknown };
  const melding = typeof f.message === "string" && f.message ? f.message : "Noe gikk galt.";
  return f.code ? `${melding} (${String(f.code)})` : melding;
}

export default function Panel() {
  const [fase, setFase] = useState<Fase>("starter");
  const [meg, setMeg] = useState<Meg | null>(null);
  const [kandidat, setKandidat] = useState<Kandidat | null>(null);
  const [sekunder, setSekunder] = useState(0);
  const [dempet, setDempet] = useState(false);
  const [tekst, setTekst] = useState<string | null>(null);

  const linje = useRef<Linje | null>(null);
  const vert = useRef<string | null>(null);
  const tillatte = useRef<string[]>([]);
  const tilstand = useRef({ fase: "starter" as Fase, sekunder: 0, kandidat: null as Kandidat | null });
  useEffect(() => {
    tilstand.current = { fase, sekunder, kandidat };
  }, [fase, sekunder, kandidat]);

  const meld = useCallback((melding: Record<string, unknown>) => {
    if (window.parent === window) return;
    // Før vertssiden har sendt noe, vet vi ikke adressen. Da sendes bare ufarlige meldinger til alle.
    window.parent.postMessage({ kilde: "dialer", ...melding }, vert.current ?? "*");
  }, []);

  // Innlogging med engangskoden fra CRM-en, og så hvem vi er.
  useEffect(() => {
    (async () => {
      try {
        const kode = new URLSearchParams(window.location.hash.slice(1)).get("kode");
        if (kode) {
          history.replaceState(null, "", window.location.pathname);
          const auth = supabase().auth;
          const forste = await auth.verifyOtp({ token_hash: kode, type: "email" });
          if (forste.error) {
            const andre = await auth.verifyOtp({ token_hash: kode, type: "magiclink" });
            if (andre.error) throw new Error("Økten er utløpt. Last siden på nytt.");
          }
        }
        const svar = await api<Meg>("/api/app/meg");
        tillatte.current = svar.kunde.innebygdFra;
        setMeg(svar);
        setFase("klar");
        meld({ type: "klar", bruker: { navn: svar.bruker.navn } });
      } catch (e) {
        setTekst(beskriv(e));
        setFase("feil");
        meld({ type: "feil", eksternId: null, melding: beskriv(e) });
      }
    })();
    return () => ekteKilde.avslutt();
  }, [meld]);

  const avslutt = useCallback(
    async (k: Kandidat) => {
      // Hent endelig status før kandidaten slippes. Etterpå finner ikke dialeren samtalen igjen.
      let status: string | null = null;
      try {
        for (let i = 0; i < 4 && !(status && status in SLUTT); i++) {
          status = await ekteKilde.status(k.id);
          if (!(status && status in SLUTT)) await new Promise((r) => setTimeout(r, 700));
        }
      } catch {}
      await api("/api/app/ko/slipp", { body: { ferdig: true } }).catch(() => {});
      const sek = tilstand.current.sekunder;
      setTekst(SLUTT[status ?? ""] ?? "Samtalen er over");
      setFase("ferdig");
      meld({ type: "avsluttet", eksternId: k.eksternId, status: status ?? "avsluttet", sekunder: sek });
    },
    [meld],
  );

  const ring = useCallback(
    async (eksternId: string) => {
      const naa = tilstand.current.fase;
      if (naa === "kobler" || naa === "ringer" || naa === "samtale") {
        meld({ type: "feil", eksternId, melding: "Det er allerede en samtale i gang." });
        return;
      }
      setTekst(null);
      setSekunder(0);
      setDempet(false);
      setKandidat(null);
      setFase("kobler");
      try {
        const { kandidat: k } = await api<{ kandidat: Kandidat }>("/api/app/ko/ta", { body: { eksternId } });
        setKandidat(k);
        const ny = await ekteKilde.ring(k.id);
        linje.current = ny;
        ny.naarLukket(() => {
          if (linje.current !== ny) return;
          linje.current = null;
          void avslutt(k);
        });
        setFase("ringer");
        meld({ type: "status", eksternId, status: "ringer", sekunder: 0 });
      } catch (e) {
        await api("/api/app/ko/slipp", { body: { ferdig: true } }).catch(() => {});
        const mikrofon = e instanceof Error && /permission|notallowed|microphone/i.test(e.name + e.message);
        const melding = mikrofon ? "Nettleseren får ikke bruke mikrofonen. Gi tilgang og prøv igjen." : beskriv(e);
        setTekst(melding);
        setFase("feil");
        meld({ type: "feil", eksternId, melding });
      }
    },
    [avslutt, meld],
  );

  // Meldinger fra vertssiden. Bare adresser kunden har godkjent får styre panelet.
  useEffect(() => {
    const lytt = (h: MessageEvent) => {
      const d = h.data as { kilde?: string; type?: string; eksternId?: unknown } | null;
      if (h.source !== window.parent || d?.kilde !== "dialer-vert") return;
      if (!erTillatt(h.origin, tillatte.current)) {
        // Si fra, så vertssiden ikke blir stående og vente på en samtale som aldri kommer.
        window.parent.postMessage(
          { kilde: "dialer", type: "feil", eksternId: d.eksternId ?? null, melding: "Denne adressen har ikke lov til å styre telefonen. Legg den til i oppsettet i dialeren." },
          h.origin,
        );
        return;
      }
      vert.current = h.origin;
      if (d.type === "ring" && typeof d.eksternId === "string" && d.eksternId) void ring(d.eksternId);
      else if (d.type === "leggPaa") linje.current?.leggPaa();
    };
    window.addEventListener("message", lytt);
    return () => window.removeEventListener("message", lytt);
  }, [ring]);

  // Følger samtalen: har kandidaten svart?
  useEffect(() => {
    if (!kandidat || fase !== "ringer") return;
    const id = setInterval(async () => {
      try {
        if ((await ekteKilde.status(kandidat.id)) === "besvart") {
          setFase((f) => (f === "ringer" ? "samtale" : f));
          meld({ type: "status", eksternId: kandidat.eksternId, status: "besvart", sekunder: 0 });
        }
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [kandidat, fase, meld]);

  // Samtaletid
  useEffect(() => {
    if (fase !== "samtale") return;
    const id = setInterval(() => setSekunder((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [fase]);

  const aktiv = fase === "kobler" || fase === "ringer" || fase === "samtale";
  const statuslinje: Record<Fase, { tekst: string; farge: string }> = {
    starter: { tekst: "Kobler til", farge: "bg-slate-500" },
    klar: { tekst: meg && !meg.ringetid.tillatt ? (meg.ringetid.grunn ?? "Utenfor ringetid") : "Klar", farge: "bg-emerald-400" },
    kobler: { tekst: "Kobler opp", farge: "bg-amber-400" },
    ringer: { tekst: "Ringer", farge: "bg-amber-400" },
    samtale: { tekst: "I samtale", farge: "bg-emerald-400" },
    ferdig: { tekst: tekst ?? "Samtalen er over", farge: "bg-slate-500" },
    feil: { tekst: "Feil", farge: "bg-red-400" },
  };

  return (
    <main className="flex min-h-screen flex-col justify-center bg-[#0d1b16] px-4 py-3 text-white">
      <p aria-live="polite" className="flex items-center gap-2 text-sm font-medium text-white/80">
        <span className={`inline-block size-2.5 shrink-0 rounded-full ${statuslinje[fase].farge}`} />
        <span className="truncate">{statuslinje[fase].tekst}</span>
        {(fase === "samtale" || (fase === "ferdig" && sekunder > 0)) && (
          <span className={`ml-auto tabular-nums ${fase === "samtale" ? "text-emerald-400" : "text-white/50"}`}>{klokke(sekunder)}</span>
        )}
      </p>

      {fase === "feil" && tekst && (
        <p role="alert" className="mt-2 text-sm text-red-200">
          {tekst}
        </p>
      )}

      {kandidat && fase !== "feil" && (
        <p className="mt-1 truncate text-sm text-white/60">
          {[kandidat.firma ?? kandidat.navn, kandidat.telefon].filter(Boolean).join(" · ")}
        </p>
      )}

      {aktiv && (
        <div className="mt-3 flex gap-2">
          <button
            disabled={fase === "kobler"}
            aria-pressed={dempet}
            onClick={() => {
              linje.current?.demp(!dempet);
              setDempet(!dempet);
            }}
            className={`flex-1 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40 ${dempet ? "bg-white text-[#0d1b16]" : "bg-white/10 hover:bg-white/20"}`}
          >
            {dempet ? "Dempet" : "Demp"}
          </button>
          <button
            disabled={fase === "kobler"}
            onClick={() => linje.current?.leggPaa()}
            className="flex-1 rounded-full bg-red-500 px-4 py-2 text-sm font-semibold hover:bg-red-400 disabled:opacity-40"
          >
            Legg på
          </button>
        </div>
      )}
    </main>
  );
}
