import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, rute, tekst } from "@/lib/api/svar";
import { svarInnkommende } from "@/lib/innkommende";

/** Selgeren har svart på en innkommende samtale i nettleseren. Gir kundekortet tilbake. */
export const POST = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const samtaleId = tekst((await lesJson(request)).samtaleId);
  if (!samtaleId) throw new ApiFeil(400, "mangler_samtale", "samtaleId må fylles ut.");
  return Response.json(await svarInnkommende(bruker, kunde, samtaleId));
});
