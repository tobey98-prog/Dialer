import { erHelligdag } from "./helligdager";

export interface Ringetider {
  tidssone: string;
  ringetid_fra: string; // "09:00" eller "09:00:00"
  ringetid_til: string;
  ringedager: number[]; // 1 = mandag, 7 = søndag
  /** Av betyr at det kan ringes når som helst. Mangler feltet, gjelder ringetiden. */
  ringetid_paa?: boolean;
}

export type RingetidSvar = { tillatt: true } | { tillatt: false; grunn: string };

const UKEDAGER: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Dato, ukedag og klokkeslett i en gitt tidssone. */
export function lokalTid(naa: Date, tidssone: string): { dato: string; ukedag: number; klokke: string } {
  const deler = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tidssone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    })
      .formatToParts(naa)
      .map((d) => [d.type, d.value]),
  );
  return {
    dato: `${deler.year}-${deler.month}-${deler.day}`,
    ukedag: UKEDAGER[deler.weekday],
    klokke: `${deler.hour}:${deler.minute}`,
  };
}

/** Sjekker om det er lov å ringe ut akkurat nå for denne kunden. */
export function sjekkRingetid(regler: Ringetider, naa: Date = new Date()): RingetidSvar {
  if (regler.ringetid_paa === false) return { tillatt: true };
  const { dato, ukedag, klokke } = lokalTid(naa, regler.tidssone);
  if (erHelligdag(dato)) return { tillatt: false, grunn: "Det er helligdag. Det ringes ikke ut i dag." };
  if (!regler.ringedager.includes(ukedag)) return { tillatt: false, grunn: "Det ringes ikke ut denne ukedagen." };
  const fra = regler.ringetid_fra.slice(0, 5);
  const til = regler.ringetid_til.slice(0, 5);
  if (klokke < fra || klokke >= til) {
    return { tillatt: false, grunn: `Utenfor ringetiden. Det ringes ut mellom ${fra} og ${til}.` };
  }
  return { tillatt: true };
}
