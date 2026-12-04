import { basisUrl } from "@/lib/env";
import { rute } from "@/lib/api/svar";
import { etterForsok } from "@/lib/innkommende";
import { twilioLeverandor } from "@/lib/telefoni/twilio";

/** Twilio melder fra om selgeren eller reservenummeret svarte. */
export const POST = rute(async (request) => {
  const basis = basisUrl(request);
  const { search, searchParams } = new URL(request.url);
  const inn = await twilioLeverandor.tolkInnkommende(request, `${basis}/api/telefoni/twilio/innkommende/etter${search}`);
  if (!inn) return new Response("Ugyldig signatur", { status: 403 });
  return etterForsok(inn, Number(searchParams.get("steg")) || 1, basis);
});
