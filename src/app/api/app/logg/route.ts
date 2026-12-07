import { krevBruker } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { hentLogg } from "@/lib/logg";

/** Dagens samtaler, hvem som må ringes opp igjen, og hva teamet gjør akkurat nå. */
export const GET = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  return Response.json(await hentLogg(bruker, kunde));
});
