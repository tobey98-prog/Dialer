import { basisUrl } from "@/lib/env";
import { rute } from "@/lib/api/svar";
import { taImot } from "@/lib/innkommende";
import { twilioLeverandor } from "@/lib/telefoni/twilio";

/** Twilio kaller denne når noen ringer et av numrene våre. Adressen settes på nummeret fra Oppsett. */
export const POST = rute(async (request) => {
  const basis = basisUrl(request);
  const inn = await twilioLeverandor.tolkInnkommende(request, `${basis}/api/telefoni/twilio/innkommende`);
  if (!inn) return new Response("Ugyldig signatur", { status: 403 });
  return taImot(inn, basis);
});
