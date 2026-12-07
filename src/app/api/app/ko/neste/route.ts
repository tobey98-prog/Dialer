import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, rute, tekst } from "@/lib/api/svar";
import { hentNeste } from "@/lib/ko/ko";

/** Gir selgeren neste kandidat i køen. */
export const POST = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const inn = await lesJson(request);
  const ringelisteId = tekst(inn.ringelisteId);
  if (!ringelisteId) throw new ApiFeil(400, "mangler_ringeliste", "ringelisteId må fylles ut.");
  return Response.json(await hentNeste(bruker, kunde, ringelisteId, typeof inn.gruppe === "string" ? inn.gruppe : null));
});
