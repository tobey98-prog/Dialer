import { krevBruker } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { statistikk } from "@/lib/statistikk";

/** Selgere ser egne tall. Administratorer ser alle, eller bare egne med ?mine=1. */
export const GET = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const url = new URL(request.url);
  const alle = bruker.rolle === "admin" && !url.searchParams.has("mine");
  return Response.json(await statistikk(kunde, url, alle ? undefined : bruker.id));
});
