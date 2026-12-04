import { krevApiNokkel } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { normaliserTelefon } from "@/lib/telefon";

const MAKS_PER_KALL = 1000;

/**
 * CRM-en sender kandidater til en ringeliste. Listen opprettes hvis den ikke
 * finnes. Kandidater som finnes fra før (samme eksternId) blir oppdatert, og
 * beholder plassen og statusen sin i køen med mindre tilbakestill er satt.
 */
export const POST = rute(async (request) => {
  const kunde = await krevApiNokkel(request);
  const inn = await lesJson(request);

  const liste = (inn.ringeliste ?? {}) as Record<string, unknown>;
  const listeEksternId = tekst(liste.eksternId);
  if (!listeEksternId) throw new ApiFeil(400, "mangler_ringeliste", "ringeliste.eksternId må fylles ut.");
  if (!Array.isArray(inn.kandidater) || (!inn.kandidater.length && inn.erstatt !== true)) {
    throw new ApiFeil(400, "mangler_kandidater", "kandidater må være en liste med minst en kandidat.");
  }
  if (inn.kandidater.length > MAKS_PER_KALL) {
    throw new ApiFeil(400, "for_mange", `Maks ${MAKS_PER_KALL} kandidater per kall.`);
  }

  const listeNavn = tekst(liste.navn);
  let ringeliste = ok(
    await db().from("ringelister").select("id, navn").eq("kunde_id", kunde.id).eq("ekstern_id", listeEksternId).maybeSingle(),
  ) as { id: string; navn: string } | null;
  if (!ringeliste) {
    ringeliste = ok(
      await db()
        .from("ringelister")
        .insert({ kunde_id: kunde.id, ekstern_id: listeEksternId, navn: listeNavn ?? listeEksternId })
        .select("id, navn")
        .single(),
    ) as { id: string; navn: string };
  } else if (listeNavn && listeNavn !== ringeliste.navn) {
    ok(await db().from("ringelister").update({ navn: listeNavn }).eq("id", ringeliste.id));
    ringeliste.navn = listeNavn;
  }

  const avvist: { eksternId: string | null; grunn: string }[] = [];
  const rader = new Map<string, Record<string, unknown>>();
  const naa = new Date().toISOString();
  for (const k of inn.kandidater as Record<string, unknown>[]) {
    const eksternId = tekst(k?.eksternId) ?? (typeof k?.eksternId === "number" ? String(k.eksternId) : null);
    if (!eksternId) {
      avvist.push({ eksternId: null, grunn: "eksternId mangler" });
      continue;
    }
    const telefon = normaliserTelefon(String(k.telefon ?? ""));
    if (!telefon) {
      avvist.push({ eksternId, grunn: "ugyldig telefonnummer" });
      continue;
    }
    const sjekket = k.reservasjonSjekket;
    let reservasjonSjekket: string | null = null;
    if (sjekket === true) reservasjonSjekket = naa;
    else if (typeof sjekket === "string" && !Number.isNaN(Date.parse(sjekket))) reservasjonSjekket = new Date(sjekket).toISOString();

    rader.set(eksternId, {
      kunde_id: kunde.id,
      ringeliste_id: ringeliste.id,
      ekstern_id: eksternId,
      navn: tekst(k.navn),
      firma: tekst(k.firma),
      telefon,
      orgnr: tekst(k.orgnr)?.replace(/\s/g, "") ?? null,
      organisasjonsform: tekst(k.organisasjonsform)?.toUpperCase() ?? null,
      reservasjon_sjekket: reservasjonSjekket,
      reservert: k.reservert === true,
      prioritet: Number.isInteger(k.prioritet) ? k.prioritet : 0,
      data: k.data && typeof k.data === "object" ? k.data : {},
      oppdatert: naa,
    });
  }

  let lagret = 0;
  if (rader.size) {
    const svar = ok(
      await db().from("kandidater").upsert([...rader.values()], { onConflict: "kunde_id,ekstern_id" }).select("id"),
    ) as { id: string }[];
    lagret = svar.length;

    if (inn.tilbakestill === true) {
      // Legg kandidatene i køen på nytt. Kandidater en selger har oppe akkurat nå røres ikke.
      ok(
        await db()
          .from("kandidater")
          .update({ status: "ko", antall_forsok: 0, siste_forsok: null, neste_tidligst: null, ring_tilbake_tid: null })
          .eq("kunde_id", kunde.id)
          .in("ekstern_id", [...rader.keys()])
          .neq("status", "laast"),
      );
    }
  }

  // erstatt: listen i kallet er hele ringelisten. CRM-en eier hvem som skal ringes.
  let tattUt = 0;
  let lagtTilbake = 0;
  if (inn.erstatt === true) {
    const iListen = ok(
      await db().from("kandidater").select("id, ekstern_id, status, ringte_tilbake").eq("ringeliste_id", ringeliste.id).in("status", ["ko", "ring_tilbake", "ferdig"]),
    ) as { id: string; ekstern_id: string; status: string; ringte_tilbake: string | null }[];
    // Den som har ringt oss tilbake uten å få svar, blir stående til en selger har ringt opp.
    const ut = iListen.filter((k) => k.status !== "ferdig" && !k.ringte_tilbake && !rader.has(k.ekstern_id)).map((k) => k.id);
    const inn2 = iListen.filter((k) => k.status === "ferdig" && rader.has(k.ekstern_id)).map((k) => k.id);
    for (let i = 0; i < ut.length; i += 200) {
      ok(await db().from("kandidater").update({ status: "ferdig", ring_tilbake_tid: null, oppdatert: naa }).in("id", ut.slice(i, i + 200)));
    }
    // Kommer en ferdig kandidat tilbake fra CRM-en, skal den ringes igjen. Hviletiden mellom forsøk gjelder fortsatt.
    for (let i = 0; i < inn2.length; i += 200) {
      ok(await db().from("kandidater").update({ status: "ko", antall_forsok: 0, oppdatert: naa }).in("id", inn2.slice(i, i + 200)));
    }
    // CRM-en bestemmer når neste forsøk skal komme. Da gjelder bare hviletiden her.
    const med = [...rader.keys()];
    for (let i = 0; i < med.length; i += 200) {
      ok(await db().from("kandidater").update({ neste_tidligst: null }).eq("ringeliste_id", ringeliste.id).in("ekstern_id", med.slice(i, i + 200)).not("neste_tidligst", "is", null));
    }
    tattUt = ut.length;
    lagtTilbake = inn2.length;
  }

  return Response.json({ ringeliste: { id: ringeliste.id, eksternId: listeEksternId, navn: ringeliste.navn }, lagret, avvist, tattUt, lagtTilbake });
});
