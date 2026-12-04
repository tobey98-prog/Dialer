import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, rute, tekst } from "@/lib/api/svar";
import { taKandidat } from "@/lib/ko/ko";

/** Innebygd panel: låser kandidaten CRM-en har valgt, så selgeren kan ringe den. */
export const POST = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const eksternId = tekst((await lesJson(request)).eksternId);
  if (!eksternId) throw new ApiFeil(400, "mangler_kandidat", "eksternId må fylles ut.");
  return Response.json({ kandidat: await taKandidat(bruker, kunde, eksternId) });
});
