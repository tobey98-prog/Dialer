import { krevApiNokkel } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { basisUrl } from "@/lib/env";
import type { Bruker } from "@/lib/db/typer";

/**
 * CRM-en ber om en økt for en av sine selgere, så selgeren slipper egen
 * innlogging i dialeren. Svaret er en adresse til det innebygde telefonpanelet
 * med en engangskode. Brukeren opprettes første gang.
 */
export const POST = rute(async (request) => {
  const kunde = await krevApiNokkel(request);
  const inn = await lesJson(request);
  const epost = tekst(inn.epost)?.toLowerCase();
  const navn = tekst(inn.navn);
  if (!epost || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(epost)) {
    throw new ApiFeil(400, "ugyldig_epost", "epost må være en gyldig e-postadresse.");
  }

  let bruker = ok(await db().from("brukere").select("*").eq("epost", epost).maybeSingle()) as Bruker | null;
  if (bruker && bruker.kunde_id !== kunde.id) {
    throw new ApiFeil(409, "bruker_hos_annen_kunde", "E-postadressen er i bruk hos en annen kunde.");
  }
  if (bruker && !bruker.aktiv) throw new ApiFeil(403, "bruker_deaktivert", "Brukeren er deaktivert i dialeren.");

  if (!bruker) {
    // Finnes kontoen fra før uten brukerrad, er det greit. Lenken under gir oss id-en.
    await db().auth.admin.createUser({ email: epost, email_confirm: true });
  }
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email: epost });
  const kode = data?.properties?.hashed_token;
  if (error || !data?.user || !kode) {
    throw new ApiFeil(500, "kunne_ikke_lage_okt", error?.message ?? "Kunne ikke lage økten.");
  }
  if (!bruker) {
    bruker = ok(
      await db()
        .from("brukere")
        .insert({ id: data.user.id, kunde_id: kunde.id, navn: navn ?? epost, epost, rolle: "selger" })
        .select("*")
        .single(),
    ) as Bruker;
  }

  // Koden ligger etter #, så den aldri havner i serverlogger.
  return Response.json({
    url: `${basisUrl(request)}/${inn.side === "ring" ? "ring" : "innebygd"}#kode=${encodeURIComponent(kode)}`,
    bruker: { id: bruker.id, navn: bruker.navn, epost: bruker.epost },
  });
});
