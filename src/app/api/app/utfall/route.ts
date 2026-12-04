import { krevBruker } from "@/lib/api/tilgang";
import { lesJson, rute } from "@/lib/api/svar";
import { registrerUtfall } from "@/lib/ko/ko";

/** Lagrer utfallet, legger på samtalen og sender utfallet til CRM-en. */
export const POST = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  return Response.json(await registrerUtfall(bruker, kunde, await lesJson(request)));
});
