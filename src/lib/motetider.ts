import "server-only";
import { createHmac } from "node:crypto";
import type { Bruker, Kunde } from "@/lib/db/typer";
import { ApiFeil } from "@/lib/api/svar";
import { lokalTid } from "@/lib/regler/ringetid";
import { standardtider } from "@/lib/regler/forsok";

export interface Motetider {
  tider: string[];
  /** kalender: hentet fra kundens system. standard: alle halvtimer i ringetiden. */
  kilde: "kalender" | "standard";
}

/**
 * Ledige møtetider en gitt dag. Har kunden lagt inn en adresse for ledige
 * tider, spør vi der, så selgeren bare ser tider som faktisk er ledige i
 * kalenderen. Ellers, eller hvis kundens system ikke svarer, vises alle
 * halvtimer i ringetiden.
 */
export async function hentMotetider(kunde: Kunde, bruker: Bruker, dato: string, eksternId: string | null): Promise<Motetider> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dato)) throw new ApiFeil(400, "ugyldig_dato", "dato må være på formen ÅÅÅÅ-MM-DD.");
  const iDag = lokalTid(new Date(), kunde.tidssone).dato;
  if (dato < iDag) return { tider: [], kilde: "standard" };

  if (kunde.tider_url) {
    const kropp = JSON.stringify({
      dato,
      tidssone: kunde.tidssone,
      bruker: { navn: bruker.navn, epost: bruker.epost },
      kandidat: eksternId ? { eksternId } : null,
    });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (kunde.webhook_hemmelighet) {
      headers["X-Dialer-Signatur"] = "sha256=" + createHmac("sha256", kunde.webhook_hemmelighet).update(kropp).digest("hex");
    }
    try {
      const svar = await fetch(kunde.tider_url, { method: "POST", headers, body: kropp, signal: AbortSignal.timeout(6000) });
      const json = (await svar.json().catch(() => null)) as { tider?: unknown } | null;
      if (svar.ok && Array.isArray(json?.tider)) {
        const naa = Date.now();
        const tider = json.tider
          .filter((t): t is string => typeof t === "string" && !Number.isNaN(Date.parse(t)) && Date.parse(t) > naa)
          .map((t) => new Date(t).toISOString())
          .sort();
        return { tider: [...new Set(tider)], kilde: "kalender" };
      }
    } catch {}
  }
  return { tider: standardtider(dato, kunde), kilde: "standard" };
}
