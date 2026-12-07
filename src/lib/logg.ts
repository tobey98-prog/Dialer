import "server-only";
import { db } from "@/lib/db/klient";
import type { Bruker, Kunde, Utfall } from "@/lib/db/typer";
import { ok } from "@/lib/api/svar";
import { lokalTilDato } from "@/lib/regler/forsok";
import { lokalTid } from "@/lib/regler/ringetid";

type TeamStatus = "samtale" | "ringer" | "etterarbeid" | "ledig" | "borte";

/**
 * Oversikten selgerne ser ved siden av køen: hvem som må ringes opp igjen,
 * dagens samtaler for hele teamet, og hva hver selger gjør akkurat nå.
 */
export async function hentLogg(bruker: Bruker, kunde: Kunde) {
  const naa = Date.now();
  const iDag = lokalTilDato(
    lokalTid(new Date(naa), kunde.tidssone).dato,
    "00:00",
    kunde.tidssone,
  ).toISOString();

  const [samtaler, tapte, laaste, selgere] = await Promise.all([
    db()
      .from("samtaler")
      .select(
        "id, retning, status, startet, avsluttet, varighet_sekunder, bruker_id, kandidater(navn, firma), brukere(navn), utfall(utfall)",
      )
      .eq("kunde_id", kunde.id)
      .gte("startet", iDag)
      .order("startet", { ascending: false })
      .limit(400),
    db()
      .from("kandidater")
      .select("id, navn, firma, telefon, ringte_tilbake")
      .eq("kunde_id", kunde.id)
      .not("ringte_tilbake", "is", null)
      .order("ringte_tilbake", { ascending: false })
      .limit(20),
    db()
      .from("kandidater")
      .select("laast_av, navn, firma")
      .eq("kunde_id", kunde.id)
      .eq("status", "laast")
      .gte("laast_tid", new Date(naa - 30 * 60_000).toISOString()),
    db()
      .from("brukere")
      .select("id, navn, sist_sett")
      .eq("kunde_id", kunde.id)
      .eq("aktiv", true)
      .order("navn"),
  ]);

  const rader = ok(samtaler) as unknown as {
    id: string;
    retning: "utgaende" | "innkommende";
    status: string;
    startet: string;
    avsluttet: string | null;
    varighet_sekunder: number | null;
    bruker_id: string | null;
    kandidater: { navn: string | null; firma: string | null } | null;
    brukere: { navn: string } | null;
    utfall: { utfall: Utfall }[] | null;
  }[];

  const iGang = new Map<string, "samtale" | "ringer">();
  const antall = new Map<string, number>();
  for (const s of rader) {
    if (!s.bruker_id) continue;
    if (s.retning === "utgaende")
      antall.set(s.bruker_id, (antall.get(s.bruker_id) ?? 0) + 1);
    const fersk = Date.parse(s.startet) > naa - 3 * 3600_000;
    if (
      !s.avsluttet &&
      fersk &&
      ["startet", "ringer", "besvart"].includes(s.status) &&
      !iGang.has(s.bruker_id)
    ) {
      iGang.set(s.bruker_id, s.status === "besvart" ? "samtale" : "ringer");
    }
  }
  const hosSelger = new Map<string, string>();
  for (const k of ok(laaste) as {
    laast_av: string | null;
    navn: string | null;
    firma: string | null;
  }[]) {
    if (k.laast_av) hosSelger.set(k.laast_av, k.firma ?? k.navn ?? "");
  }

  return {
    tapte: (
      ok(tapte) as {
        id: string;
        navn: string | null;
        firma: string | null;
        telefon: string;
        ringte_tilbake: string;
      }[]
    ).map((k) => ({
      id: k.id,
      navn: k.navn,
      firma: k.firma,
      telefon: k.telefon,
      tid: k.ringte_tilbake,
    })),
    samtaler: rader.slice(0, 60).map((s) => ({
      id: s.id,
      tid: s.startet,
      innkommende: s.retning === "innkommende",
      navn: s.kandidater?.navn ?? null,
      firma: s.kandidater?.firma ?? null,
      selger: s.brukere?.navn ?? null,
      min: s.bruker_id === bruker.id,
      utfall: s.utfall?.[0]?.utfall ?? null,
      status: s.status,
      sekunder: s.varighet_sekunder ?? 0,
    })),
    // Bare de som har vært innom i dag. Kontoer som ikke ringer, skal ikke fylle listen.
    team: (
      ok(selgere) as { id: string; navn: string; sist_sett: string | null }[]
    )
      .filter(
        (b) =>
          (!!b.sist_sett && b.sist_sett >= iDag) ||
          antall.has(b.id) ||
          iGang.has(b.id),
      )
      .map((b) => {
        const paa = !!b.sist_sett && Date.parse(b.sist_sett) > naa - 90_000;
        const status: TeamStatus =
          iGang.get(b.id) ??
          (hosSelger.has(b.id) ? "etterarbeid" : paa ? "ledig" : "borte");
        return {
          id: b.id,
          navn: b.navn,
          status,
          hvem: hosSelger.get(b.id) ?? null,
          samtaler: antall.get(b.id) ?? 0,
        };
      }),
  };
}
