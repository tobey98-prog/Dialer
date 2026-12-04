import { basisUrl } from "@/lib/env";
import { rute } from "@/lib/api/svar";
import { startSamtale } from "@/lib/ko/ko";
import { twilioLeverandor } from "@/lib/telefoni/twilio";

/**
 * Twilio kaller denne når en selger starter en samtale fra nettleseren.
 * Adressen legges inn som Voice URL på TwiML-appen i Twilio.
 */
export const POST = rute(async (request) => {
  const basis = basisUrl(request);
  const oppringing = await twilioLeverandor.tolkOppringing(request, `${basis}/api/telefoni/twilio/tale`);
  if (!oppringing) return new Response("Ugyldig signatur", { status: 403 });
  return startSamtale(oppringing, `${basis}/api/telefoni/twilio/status`);
});
