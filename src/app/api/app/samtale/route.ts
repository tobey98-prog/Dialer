import { krevBruker } from "@/lib/api/tilgang";
import { ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";

/** Status på selgerens siste samtale med en kandidat: GET /api/app/samtale?kandidatId=... */
export const GET = rute(async (request) => {
  const { bruker } = await krevBruker(request);
  const kandidatId = new URL(request.url).searchParams.get("kandidatId") ?? "";
  // Bare samtaler fra denne økten teller, ikke tidligere forsøk på samme kandidat.
  const kandidat = ok(
    await db().from("kandidater").select("laast_tid").eq("id", kandidatId).eq("laast_av", bruker.id).maybeSingle(),
  ) as { laast_tid: string | null } | null;
  if (!kandidat?.laast_tid) return Response.json({ samtale: null });
  const samtale = ok(
    await db()
      .from("samtaler")
      .select("id, status, startet, besvart, avsluttet, varighet_sekunder")
      .eq("bruker_id", bruker.id)
      .eq("kandidat_id", kandidatId)
      .gte("startet", kandidat.laast_tid)
      .order("startet", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  return Response.json({ samtale });
});
