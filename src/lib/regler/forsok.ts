import { erHelligdag } from "./helligdager";
import { lokalTid, type Ringetider } from "./ringetid";

export interface Forsoksregler extends Ringetider {
  hvile_minutter: number;
  spre_forsok: boolean;
}

/** Gjør et lokalt tidspunkt (dato og klokkeslett i en tidssone) om til et øyeblikk. */
export function lokalTilDato(dato: string, klokke: string, tidssone: string): Date {
  const [aar, mnd, dag] = dato.split("-").map(Number);
  const [time, minutt] = klokke.split(":").map(Number);
  const onsket = Date.UTC(aar, mnd - 1, dag, time, minutt);
  let gjett = onsket;
  // To runder holder, også rundt overgangen mellom sommertid og vintertid.
  for (let i = 0; i < 2; i++) {
    const l = lokalTid(new Date(gjett), tidssone);
    const [a, m, d] = l.dato.split("-").map(Number);
    const [t, mi] = l.klokke.split(":").map(Number);
    gjett += onsket - Date.UTC(a, m - 1, d, t, mi);
  }
  return new Date(gjett);
}

const leggTilDager = (dato: string, dager: number) => {
  const d = new Date(`${dato}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dager);
  return d.toISOString().slice(0, 10);
};

/** Er dette en dag det ringes ut hos kunden? */
export function erRingedag(dato: string, regler: Ringetider): boolean {
  const ukedag = lokalTid(lokalTilDato(dato, "12:00", regler.tidssone), regler.tidssone).ukedag;
  return regler.ringedager.includes(ukedag) && !erHelligdag(dato);
}

/** Første ringedag etter en gitt dato. */
export function nesteRingedag(dato: string, regler: Ringetider): string {
  let d = dato;
  for (let i = 0; i < 14; i++) {
    d = leggTilDager(d, 1);
    if (erRingedag(d, regler)) return d;
  }
  return d;
}

/**
 * Når en kandidat som ikke svarte tidligst skal ringes igjen.
 * Første gang etter hviletiden. Deretter neste ringedag, på den andre halvdelen
 * av dagen: den som ikke tar telefonen om formiddagen, prøves om ettermiddagen.
 */
export function nesteForsokTid(naa: Date, antallForsok: number, regler: Forsoksregler): Date {
  const etterHvile = new Date(naa.getTime() + regler.hvile_minutter * 60_000);
  if (!regler.spre_forsok || antallForsok <= 1) return etterHvile;

  const { dato, klokke } = lokalTid(naa, regler.tidssone);
  const fra = regler.ringetid_fra.slice(0, 5);
  const til = regler.ringetid_til.slice(0, 5);
  const ettermiddag = fra < "13:00" && "13:00" < til ? "13:00" : fra;
  const maal = klokke < "12:00" ? ettermiddag : fra;
  const neste = lokalTilDato(nesteRingedag(dato, regler), maal, regler.tidssone);
  return neste > etterHvile ? neste : etterHvile;
}

/** Halvtimer i ringetiden en gitt dag, fra et kvarter fram i tid. Brukes når kunden ikke har koblet til kalender. */
export function standardtider(dato: string, regler: Ringetider, naa: Date = new Date()): string[] {
  if (!erRingedag(dato, regler)) return [];
  const tider: string[] = [];
  const slutt = lokalTilDato(dato, regler.ringetid_til.slice(0, 5), regler.tidssone).getTime();
  for (let t = lokalTilDato(dato, regler.ringetid_fra.slice(0, 5), regler.tidssone).getTime(); t + 30 * 60_000 <= slutt; t += 30 * 60_000) {
    if (t > naa.getTime() + 15 * 60_000) tider.push(new Date(t).toISOString());
  }
  return tider;
}
