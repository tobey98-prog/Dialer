import { krevBruker } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { slipp } from "@/lib/ko/ko";

/** Selgeren tar pause eller hopper over: kandidaten går tilbake i køen. */
export const POST = rute(async (request) => {
  const { bruker } = await krevBruker(request);
  await slipp(bruker);
  return Response.json({ ok: true });
});
