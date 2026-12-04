import { krevBruker } from "@/lib/api/tilgang";
import { rute } from "@/lib/api/svar";
import { slipp } from "@/lib/ko/ko";

/** Selgeren tar pause eller hopper over: kandidaten går tilbake i køen. */
export const POST = rute(async (request) => {
  const { bruker } = await krevBruker(request);
  // Det innebygde panelet sender { ferdig: true }: der eier CRM-en køen.
  const inn = (await request.json().catch(() => null)) as { ferdig?: unknown } | null;
  await slipp(bruker, inn?.ferdig === true ? "ferdig" : "ko");
  return Response.json({ ok: true });
});
