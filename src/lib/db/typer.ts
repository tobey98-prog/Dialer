// Radtyper som speiler tabellene i supabase/migrations.

export const UTFALL = ["snakket_med", "mote_booket", "ring_tilbake", "ikke_svar", "nei_takk", "feil_nummer"] as const;
export type Utfall = (typeof UTFALL)[number];

export type KandidatStatus = "ko" | "laast" | "ring_tilbake" | "ferdig" | "sperret";
export type SamtaleStatusDb = "startet" | "ringer" | "besvart" | "opptatt" | "ikke_svar" | "feilet" | "avsluttet";

export interface Kunde {
  id: string;
  navn: string;
  tidssone: string;
  ringetid_fra: string;
  ringetid_til: string;
  ringedager: number[];
  ringetid_paa: boolean;
  opptak_standard: boolean;
  maks_forsok: number;
  hvile_minutter: number;
  webhook_url: string | null;
  webhook_hemmelighet: string | null;
  innebygd_fra: string[];
  spre_forsok: boolean;
  tider_url: string | null;
  viderekobling: string | null;
}

export interface Bruker {
  id: string;
  kunde_id: string;
  navn: string;
  epost: string;
  rolle: "selger" | "admin";
  sist_sett: string | null;
  aktiv: boolean;
}

export interface Nummer {
  id: string;
  kunde_id: string;
  nummer: string;
  etikett: string | null;
  type: "utgaende" | "ppl";
  standard: boolean;
  aktiv: boolean;
}

export interface Ringeliste {
  id: string;
  kunde_id: string;
  navn: string;
  ekstern_id: string | null;
  nummer_id: string | null;
  opptak: boolean | null;
  aktiv: boolean;
}

export interface Kandidat {
  id: string;
  kunde_id: string;
  ringeliste_id: string;
  ekstern_id: string;
  navn: string | null;
  firma: string | null;
  telefon: string;
  orgnr: string | null;
  organisasjonsform: string | null;
  reservasjon_sjekket: string | null;
  reservert: boolean;
  status: KandidatStatus;
  prioritet: number;
  laast_av: string | null;
  laast_tid: string | null;
  ring_tilbake_tid: string | null;
  antall_forsok: number;
  siste_forsok: string | null;
  neste_tidligst: string | null;
  ringte_tilbake: string | null;
  siste_utfall: Utfall | null;
  data: Record<string, unknown>;
}

export interface Samtale {
  id: string;
  kunde_id: string;
  kandidat_id: string | null;
  bruker_id: string | null;
  retning: "utgaende" | "innkommende";
  fra: string;
  til: string;
  leverandor: string;
  leverandor_samtale_id: string;
  status: SamtaleStatusDb;
  startet: string;
  besvart: string | null;
  avsluttet: string | null;
  varighet_sekunder: number | null;
  opptak: boolean;
  opptak_url: string | null;
}
