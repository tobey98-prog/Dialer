import { krevBruker } from "@/lib/api/tilgang";
import { lesJson, rute } from "@/lib/api/svar";
import { registrerUtfall } from "@/lib/ko/ko";

// Et booket møte venter på svar fra CRM-en, som lager møtet i kalenderen.
export const maxDuration = 60;

/** Lagrer utfallet, legger på samtalen og sender utfallet til CRM-en. */
export const POST = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  return Response.json(await registrerUtfall(bruker, kunde, await lesJson(request)));
});
