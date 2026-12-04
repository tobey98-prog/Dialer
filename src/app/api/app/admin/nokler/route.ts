import { krevBruker, nyNokkel } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";

export const GET = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  const nokler = ok(
    await db()
      .from("api_nokler")
      .select("id, navn, prefiks, sist_brukt, tilbakekalt, opprettet")
      .eq("kunde_id", kunde.id)
      .order("opprettet", { ascending: false }),
  );
  return Response.json({ nokler });
});

/** Lager en ny API-nøkkel. Nøkkelen vises bare i dette svaret og kan ikke hentes frem igjen. */
export const POST = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  const navn = tekst((await lesJson(request)).navn);
  if (!navn) throw new ApiFeil(400, "mangler_navn", "Gi nøkkelen et navn.");
  const { nokkel, prefiks, hash } = nyNokkel();
  const rad = ok(
    await db().from("api_nokler").insert({ kunde_id: kunde.id, navn, prefiks, nokkel_hash: hash }).select("id").single(),
  ) as { id: string };
  return Response.json({ id: rad.id, navn, nokkel });
});
