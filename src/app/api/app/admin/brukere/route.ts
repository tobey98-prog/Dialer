import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { basisUrl } from "@/lib/env";

/** Inviterer en ny selger. Brukeren får en e-post med lenke for å velge passord. */
export const POST = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  const inn = await lesJson(request);
  const navn = tekst(inn.navn);
  const epost = tekst(inn.epost)?.toLowerCase();
  if (!navn || !epost || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(epost)) {
    throw new ApiFeil(400, "ugyldig_bruker", "Fyll ut navn og en gyldig e-postadresse.");
  }
  const { data, error } = await db().auth.admin.inviteUserByEmail(epost, {
    redirectTo: `${basisUrl(request)}/logg-inn`,
  });
  if (error || !data.user) throw new ApiFeil(400, "kunne_ikke_invitere", error?.message ?? "Kunne ikke invitere brukeren.");
  ok(
    await db()
      .from("brukere")
      .insert({ id: data.user.id, kunde_id: kunde.id, navn, epost, rolle: inn.rolle === "admin" ? "admin" : "selger" }),
  );
  return Response.json({ id: data.user.id, navn, epost });
});
