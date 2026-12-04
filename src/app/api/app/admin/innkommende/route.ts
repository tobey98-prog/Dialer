import { krevBruker } from "@/lib/api/tilgang";
import { ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { basisUrl } from "@/lib/env";
import { telefoni } from "@/lib/telefoni";

/** Kobler kundens numre til dialeren, så innkommende samtaler havner her. */
export const POST = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  const numre = ok(await db().from("numre").select("nummer").eq("kunde_id", kunde.id).eq("aktiv", true)) as { nummer: string }[];
  const koblet = await telefoni().kobleNumre(
    numre.map((n) => n.nummer),
    `${basisUrl(request)}/api/telefoni/twilio/innkommende`,
  );
  return Response.json({ koblet, numre: numre.length });
});
