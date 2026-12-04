import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, rute } from "@/lib/api/svar";
import { koOversikt } from "@/lib/ko/ko";

/** Oversikt over køen for en ringeliste: GET /api/app/ko?ringelisteId=... */
export const GET = rute(async (request) => {
  const { kunde } = await krevBruker(request);
  const ringelisteId = new URL(request.url).searchParams.get("ringelisteId");
  if (!ringelisteId) throw new ApiFeil(400, "mangler_ringeliste", "ringelisteId må fylles ut.");
  return Response.json(await koOversikt(kunde, ringelisteId));
});
