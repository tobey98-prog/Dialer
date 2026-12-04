import { krevApiNokkel } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { statistikk } from "@/lib/statistikk";

/** Statistikk per selger per dag: GET /api/v1/statistikk?fra=ÅÅÅÅ-MM-DD&til=ÅÅÅÅ-MM-DD */
export const GET = rute(async (request) => {
  const kunde = await krevApiNokkel(request);
  return Response.json(await statistikk(kunde, new URL(request.url)));
});
