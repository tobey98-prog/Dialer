import { krevBruker } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { telefoni } from "@/lib/telefoni";

/** Kortlevd token som gjør nettleseren til en telefon. */
export const POST = rute(async (request) => {
  const { bruker } = await krevBruker(request);
  return Response.json({ token: await telefoni().lagKlientToken(bruker.id) });
});
