"use client";

// Ringesiden snakker bare med dette grensesnittet. Den ekte kilden bruker
// dialerens API og Twilio. Demoen bruker oppdiktede data og ringer ingen.

import type { Device } from "@twilio/voice-sdk";
import { api } from "@/lib/klient/api";
import { supabase } from "@/lib/klient/supabase";

export type UtfallId = "snakket_med" | "mote_booket" | "ring_tilbake" | "ikke_svar" | "nei_takk" | "feil_nummer";

export interface Meg {
  bruker: { id: string; navn: string; epost?: string; rolle: "selger" | "admin" };
  kunde: { navn: string };
  ringetid: { tillatt: boolean; grunn: string | null };
  ringelister: { id: string; navn: string; iKo: number }[];
}

export interface Hendelse {
  utfall: UtfallId;
  notat: string | null;
  tid: string;
  selger: string | null;
  varighetSekunder: number | null;
}

export interface Kandidat {
  id: string;
  navn: string | null;
  firma: string | null;
  telefon: string;
  orgnr: string | null;
  antallForsok: number;
  sisteUtfall: UtfallId | null;
  data: Record<string, unknown>;
  historikk: Hendelse[];
}

export interface Ko {
  /** Gruppene køen kan deles i, for eksempel bransjer. Tomt navn betyr uten gruppe. */
  grupper?: { navn: string; klare: number }[];
  klare: number;
  venter: number;
  kommende: { id: string; navn: string | null; firma: string | null; telefon: string; antallForsok: number; ringTilbake: boolean; data?: Record<string, unknown> }[];
  tilbakeringinger: { id: string; navn: string | null; firma: string | null; tid: string }[];
  /** Kandidater som kommer tilbake senere: avtalt tilbakeringing eller hvile etter et forsøk uten svar. */
  ventende?: { id: string; navn: string | null; firma: string | null; tid: string; avtalt: boolean; antallForsok: number }[];
}

/** Oversikten ved siden av køen: tapte anrop, dagens samtaler og hva teamet gjør nå. */
export interface Logg {
  tapte: { id: string; navn: string | null; firma: string | null; telefon: string; tid: string }[];
  samtaler: {
    id: string;
    tid: string;
    innkommende: boolean;
    navn: string | null;
    firma: string | null;
    selger: string | null;
    min: boolean;
    utfall: UtfallId | null;
    status: string;
    sekunder: number;
  }[];
  team: { id: string; navn: string; status: "samtale" | "ringer" | "etterarbeid" | "ledig" | "borte"; hvem: string | null; samtaler: number }[];
}

export interface Motetider {
  tider: string[];
  kilde: "kalender" | "standard";
}

export interface Tall {
  samtaler: number;
  svar: number;
  moter: number;
  ringetidSekunder: number;
}

/** En åpen telefonlinje fra nettleseren. */
export interface Linje {
  leggPaa(): void;
  demp(av: boolean): void;
  tast(siffer: string): void;
  /** Kalles en gang når linjen er lukket, uansett hvem som la på. */
  naarLukket(lytter: () => void): void;
}

/** En kunde som ringer tilbake mens selgeren har ringesiden åpen. */
export interface Innringing {
  fra: string;
  /** Tar samtalen. Gir linjen og kundekortet, hvis innringeren er kjent. */
  svar(): Promise<{ linje: Linje; kandidat: Kandidat | null }>;
  avvis(): void;
  /** Kalles hvis innringeren legger på før selgeren har svart. */
  naarBorte(lytter: () => void): void;
}

export interface LagreUtfall {
  kandidatId: string;
  utfall: UtfallId;
  notat: string;
  ringTilbakeTid: string | null;
  moteTid: string | null;
  /** Fylles ut når utfallet er møte booket. */
  mote?: { kontaktperson: string; epost: string; mobil: string; motetype: "video" | "telefon" | "fysisk" };
}

export interface Kilde {
  demo: boolean;
  meg(): Promise<Meg>;
  tall(): Promise<Tall>;
  ko(ringelisteId: string, gruppe?: string | null): Promise<Ko>;
  neste(ringelisteId: string, gruppe?: string | null): Promise<{ kandidat: Kandidat | null; grunn: string | null }>;
  ring(kandidatId: string): Promise<Linje>;
  /** Status på samtalen med kandidaten: ringer, besvart, ikke_svar, opptatt, feilet eller avsluttet. */
  status(kandidatId: string): Promise<string | null>;
  /** Gir en advarsel tilbake hvis utfallet ble lagret, men noe bør sjekkes. */
  utfall(inn: LagreUtfall): Promise<string | null | void>;
  /** Ledige møtetider en dag (ÅÅÅÅ-MM-DD). */
  motetider(dato: string, kandidatId: string): Promise<Motetider>;
  slipp(): Promise<void>;
  logg?(): Promise<Logg>;
  /** Henter en bestemt kandidat, for eksempel en som har ringt tilbake. */
  hent?(kandidatId: string): Promise<{ kandidat: Kandidat | null; grunn: string | null }>;
  /** Gjør nettleseren klar til å ta imot samtaler, og sier fra når noen ringer. */
  lyttInnkommende?(lytter: (innringing: Innringing) => void): Promise<void>;
  loggUt(): Promise<void>;
  avslutt(): void;
}

interface Samtalelinje {
  disconnect(): void;
  mute(av: boolean): void;
  sendDigits(siffer: string): void;
  on(hendelse: string, lytter: () => void): unknown;
}

function tilLinje(samtale: Samtalelinje): Linje {
  return {
    leggPaa: () => samtale.disconnect(),
    demp: (av) => samtale.mute(av),
    tast: (siffer) => samtale.sendDigits(siffer),
    naarLukket(lytter) {
      let meldt = false;
      const en = () => {
        if (!meldt) lytter();
        meldt = true;
      };
      samtale.on("disconnect", en);
      samtale.on("cancel", en);
      samtale.on("error", en);
    },
  };
}

let enhet: Device | null = null;
let sisteEnhetsfeil: Error | null = null;

async function kobleTil(): Promise<Device> {
  if (enhet) return enhet;
  const hentToken = async () => (await api<{ token: string }>("/api/app/telefon/token", { method: "POST" })).token;
  const { Device } = await import("@twilio/voice-sdk");
  const ny = new Device(await hentToken(), { closeProtection: true });
  ny.on("tokenWillExpire", () => hentToken().then((t) => ny.updateToken(t)).catch(() => {}));
  // Twilio melder feil på enheten, ikke på selve oppringingen. Ta vare på den siste.
  ny.on("error", (feil: Error) => {
    sisteEnhetsfeil = feil;
  });
  enhet = ny;
  return ny;
}

export const ekteKilde: Kilde = {
  demo: false,
  meg: () => api<Meg>("/api/app/meg"),
  async tall() {
    const { rader } = await api<{ rader: Tall[] }>("/api/app/statistikk?mine=1");
    const sum = (felt: keyof Tall) => rader.reduce((s, r) => s + r[felt], 0);
    return { samtaler: sum("samtaler"), svar: sum("svar"), moter: sum("moter"), ringetidSekunder: sum("ringetidSekunder") };
  },
  ko: (id, gruppe) => api<Ko>(`/api/app/ko?ringelisteId=${id}${gruppe == null ? "" : `&gruppe=${encodeURIComponent(gruppe)}`}`),
  neste: (id, gruppe) => api("/api/app/ko/neste", { body: { ringelisteId: id, gruppe: gruppe ?? null } }),
  async ring(kandidatId) {
    const telefon = await kobleTil();
    // Gi opp hvis telefonitjenesten ikke svarer, så selgeren ikke blir stående fast.
    sisteEnhetsfeil = null;
    const samtale = await Promise.race([
      // Avviser Twilio tilkoblingen, kommer avvisningen uten innhold. Bruk feilen enheten meldte.
      telefon.connect({ params: { kandidatId } }).catch((feil: unknown) => {
        throw feil ?? sisteEnhetsfeil ?? new Error("Twilio avviste tilkoblingen. Sjekk Twilio-nøklene i oppsettet.");
      }),
      new Promise<never>((_, avvis) =>
        setTimeout(() => avvis(new Error("Fikk ikke kontakt med telefonitjenesten. Sjekk nettforbindelsen og prøv igjen.")), 15000),
      ),
    ]);
    return tilLinje(samtale);
  },
  async lyttInnkommende(lytter) {
    const telefon = await kobleTil();
    telefon.on("incoming", (samtale) => {
      const samtaleId = samtale.customParameters.get("samtaleId") ?? null;
      lytter({
        fra: samtale.parameters.From ?? "",
        async svar() {
          samtale.accept();
          const svar = samtaleId
            ? await api<{ kandidat: Kandidat | null }>("/api/app/innkommende", { body: { samtaleId } })
            : { kandidat: null };
          return { linje: tilLinje(samtale), kandidat: svar.kandidat };
        },
        avvis: () => samtale.reject(),
        naarBorte(l) {
          samtale.on("cancel", l);
          samtale.on("disconnect", l);
        },
      });
    });
    await telefon.register();
  },
  async status(kandidatId) {
    const { samtale } = await api<{ samtale: { status: string } | null }>(`/api/app/samtale?kandidatId=${kandidatId}`);
    return samtale?.status ?? null;
  },
  utfall: async (inn) => (await api<{ advarsel?: string | null }>("/api/app/utfall", { body: inn })).advarsel ?? null,
  logg: () => api<Logg>("/api/app/logg"),
  hent: (kandidatId) => api("/api/app/ko/ta", { body: { kandidatId } }),
  motetider: (dato, kandidatId) => api<Motetider>(`/api/app/motetider?dato=${dato}&kandidatId=${kandidatId}`),
  slipp: async () => void (await api("/api/app/ko/slipp", { method: "POST" })),
  async loggUt() {
    await api("/api/app/ko/slipp", { method: "POST" }).catch(() => {});
    await supabase().auth.signOut();
  },
  avslutt() {
    enhet?.destroy();
    enhet = null;
  },
};
