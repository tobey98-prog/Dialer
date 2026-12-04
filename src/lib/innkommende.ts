import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db/klient";
import type { Bruker, Kandidat, Kunde, Samtale } from "@/lib/db/typer";
import { ApiFeil, ok } from "@/lib/api/svar";
import { historikk, kandidatUt, samtaleUt, slipp } from "@/lib/ko/ko";
import { telefoni, type Innkommende } from "@/lib/telefoni";
import { sendWebhook } from "@/lib/webhook";

// Når en kunde ringer tilbake til et av numrene våre:
//   1. Vi finner selgeren som ringte dem sist, og ringer i nettleseren hans.
//   2. Svarer ikke selgeren, settes samtalen over til kundens reservenummer, hvis det er satt.
//   3. Svarer ingen, får innringeren beskjed om at vi ringer tilbake, og
//      kandidaten legges først i køen.

const etterUrl = (basis: string, steg: number) => `${basis}/api/telefoni/twilio/innkommende/etter?steg=${steg}`;

async function meldAvsluttet(samtaleId: string) {
  const samtale = ok(await db().from("samtaler").select("*").eq("id", samtaleId).single()) as Samtale;
  const kunde = ok(await db().from("kunder").select("*").eq("id", samtale.kunde_id).single()) as Kunde;
  const kandidat = samtale.kandidat_id
    ? (ok(await db().from("kandidater").select("id, ekstern_id").eq("id", samtale.kandidat_id).maybeSingle()) as Pick<Kandidat, "id" | "ekstern_id"> | null)
    : null;
  const bruker = samtale.bruker_id
    ? (ok(await db().from("brukere").select("id, navn, epost").eq("id", samtale.bruker_id).maybeSingle()) as Pick<Bruker, "id" | "navn" | "epost"> | null)
    : null;
  await sendWebhook(kunde, "samtale.avsluttet", {
    kandidat: kandidat && { id: kandidat.id, eksternId: kandidat.ekstern_id },
    brukerId: samtale.bruker_id,
    bruker,
    samtale: samtaleUt(samtale),
  });
}

/** Ingen svarte. Innringeren får beskjed, og kandidaten legges først i køen. */
async function tapt(kunde: Kunde, samtale: Samtale): Promise<Response> {
  const naa = new Date().toISOString();
  ok(await db().from("samtaler").update({ status: "ikke_svar", avsluttet: naa, varighet_sekunder: 0 }).eq("id", samtale.id));
  if (samtale.kandidat_id) {
    ok(
      await db()
        .from("kandidater")
        .update({ status: "ring_tilbake", ring_tilbake_tid: naa, ringte_tilbake: naa, oppdatert: naa })
        .eq("id", samtale.kandidat_id)
        .in("status", ["ko", "ring_tilbake", "ferdig"]),
    );
  }
  after(() => meldAvsluttet(samtale.id));
  return telefoni().svarAvvis(`Hei, du har ringt ${kunde.navn}. Vi er opptatt akkurat nå, og ringer deg tilbake så snart vi kan.`);
}

function reserve(kunde: Kunde, samtale: Samtale, basis: string, alleredeViderekoblet: boolean): Promise<Response> | Response {
  if (kunde.viderekobling && !alleredeViderekoblet) {
    return telefoni().svarViderekoble({ til: kunde.viderekobling, fra: samtale.til, etterUrl: etterUrl(basis, 2) });
  }
  return tapt(kunde, samtale);
}

/** En samtale kommer inn til et av numrene våre. */
export async function taImot(i: Innkommende, basis: string): Promise<Response> {
  const tlf = telefoni();
  const nummer = ok(await db().from("numre").select("kunde_id").eq("nummer", i.til).eq("aktiv", true).limit(1).maybeSingle()) as { kunde_id: string } | null;
  if (!nummer) return tlf.svarAvvis("Nummeret er ikke i bruk.");
  const kunde = ok(await db().from("kunder").select("*").eq("id", nummer.kunde_id).single()) as Kunde;

  // Hvem ringte dette nummeret sist? Den selgeren får samtalen.
  const siste = ok(
    await db()
      .from("samtaler")
      .select("kandidat_id, bruker_id")
      .eq("kunde_id", kunde.id)
      .eq("retning", "utgaende")
      .eq("til", i.fra)
      .order("startet", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as { kandidat_id: string | null; bruker_id: string | null } | null;
  let kandidatId = siste?.kandidat_id ?? null;
  if (!kandidatId) {
    const kjent = ok(
      await db().from("kandidater").select("id").eq("kunde_id", kunde.id).eq("telefon", i.fra).order("oppdatert", { ascending: false }).limit(1).maybeSingle(),
    ) as { id: string } | null;
    kandidatId = kjent?.id ?? null;
  }
  const bruker = siste?.bruker_id
    ? (ok(await db().from("brukere").select("id, aktiv").eq("id", siste.bruker_id).maybeSingle()) as Pick<Bruker, "id" | "aktiv"> | null)
    : null;

  const samtale = ok(
    await db()
      .from("samtaler")
      .upsert(
        {
          kunde_id: kunde.id,
          kandidat_id: kandidatId,
          bruker_id: bruker?.aktiv ? bruker.id : null,
          retning: "innkommende",
          fra: i.fra,
          til: i.til,
          leverandor: tlf.navn,
          leverandor_samtale_id: i.leverandorSamtaleId,
          status: "ringer",
        },
        { onConflict: "leverandor,leverandor_samtale_id" },
      )
      .select("*")
      .single(),
  ) as Samtale;

  if (bruker?.aktiv) return tlf.svarTilSelger({ brukerId: bruker.id, samtaleId: samtale.id, etterUrl: etterUrl(basis, 1) });
  return reserve(kunde, samtale, basis, false);
}

/** Leverandøren melder fra om hvordan forsøket på å sette over gikk. */
export async function etterForsok(i: Innkommende, steg: number, basis: string): Promise<Response> {
  const tlf = telefoni();
  const samtale = ok(
    await db().from("samtaler").select("*").eq("leverandor", tlf.navn).eq("leverandor_samtale_id", i.leverandorSamtaleId).maybeSingle(),
  ) as Samtale | null;
  if (!samtale) return tlf.svarTom();

  if (i.besvart) {
    const naa = new Date();
    const varighet = i.varighetSekunder ?? 0;
    ok(
      await db()
        .from("samtaler")
        .update({
          status: "avsluttet",
          avsluttet: naa.toISOString(),
          varighet_sekunder: varighet,
          besvart: samtale.besvart ?? new Date(naa.getTime() - varighet * 1000).toISOString(),
        })
        .eq("id", samtale.id),
    );
    after(() => meldAvsluttet(samtale.id));
    return tlf.svarTom();
  }
  const kunde = ok(await db().from("kunder").select("*").eq("id", samtale.kunde_id).single()) as Kunde;
  return reserve(kunde, samtale, basis, steg >= 2);
}

/** Selgeren tok samtalen i nettleseren. Kandidaten låses til selgeren, så utfallet kan lagres som vanlig. */
export async function svarInnkommende(bruker: Bruker, kunde: Kunde, samtaleId: string) {
  const samtale = ok(
    await db().from("samtaler").select("*").eq("id", samtaleId).eq("kunde_id", kunde.id).eq("retning", "innkommende").maybeSingle(),
  ) as Samtale | null;
  if (!samtale || samtale.bruker_id !== bruker.id) throw new ApiFeil(404, "ukjent_samtale", "Samtalen finnes ikke.");

  if (!samtale.besvart) ok(await db().from("samtaler").update({ status: "besvart", besvart: new Date().toISOString() }).eq("id", samtale.id));

  if (!samtale.kandidat_id) return { kandidat: null, fra: samtale.fra };
  await slipp(bruker);
  const kandidat = ok(
    await db()
      .from("kandidater")
      // Låsen settes til samtalens start, så samtalen regnes med når utfallet lagres.
      .update({ status: "laast", laast_av: bruker.id, laast_tid: samtale.startet, ringte_tilbake: null, oppdatert: new Date().toISOString() })
      .eq("id", samtale.kandidat_id)
      .select("*")
      .single(),
  ) as Kandidat;
  return { kandidat: { ...kandidatUt(kandidat), historikk: await historikk(kandidat.id) }, fra: samtale.fra };
}
