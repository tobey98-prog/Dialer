import "server-only";
import { db } from "@/lib/db/klient";
import type { Kunde } from "@/lib/db/typer";
import { ApiFeil, ok } from "@/lib/api/svar";
import { lokalTid } from "@/lib/regler/ringetid";

interface Rad {
  dag: string;
  bruker_id: string | null;
  navn: string | null;
  samtaler: number;
  svar: number;
  moter: number;
  ringetid_sekunder: number;
}

/** Samtaler, svar og bookede møter per selger per dag. Standard er i dag. */
export async function statistikk(kunde: Kunde, url: URL, brukerId?: string) {
  const idag = lokalTid(new Date(), kunde.tidssone).dato;
  const fra = url.searchParams.get("fra") ?? idag;
  const til = url.searchParams.get("til") ?? idag;
  if (![fra, til].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) {
    throw new ApiFeil(400, "ugyldig_dato", "fra og til må være datoer på formen ÅÅÅÅ-MM-DD.");
  }
  const rader = ok(
    await db().rpc("statistikk_per_selger", { p_kunde: kunde.id, p_fra: fra, p_til: til, p_tidssone: kunde.tidssone }),
  ) as Rad[];
  return {
    fra,
    til,
    rader: rader
      .filter((r) => !brukerId || r.bruker_id === brukerId)
      .map((r) => ({
        dag: r.dag,
        brukerId: r.bruker_id,
        navn: r.navn,
        samtaler: Number(r.samtaler),
        svar: Number(r.svar),
        moter: Number(r.moter),
        ringetidSekunder: Number(r.ringetid_sekunder),
      })),
  };
}
