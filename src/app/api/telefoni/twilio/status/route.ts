import { basisUrl } from "@/lib/env";
import { rute } from "@/lib/api/svar";
import { oppdaterSamtale } from "@/lib/ko/ko";
import { twilioLeverandor } from "@/lib/telefoni/twilio";

/** Twilio melder fra om status på samtaler og ferdige opptak. */
export const POST = rute(async (request) => {
  const { search } = new URL(request.url);
  const hendelse = await twilioLeverandor.tolkStatus(request, `${basisUrl(request)}/api/telefoni/twilio/status${search}`);
  if (hendelse) await oppdaterSamtale(twilioLeverandor.navn, hendelse);
  // Ugyldige meldinger får også 204, så ingen kan bruke svaret til å gjette seg frem.
  return new Response(null, { status: 204 });
});
