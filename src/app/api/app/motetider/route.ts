import { krevBruker } from "@/lib/api/tilgang";
import { ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { hentMotetider } from "@/lib/motetider";

/** Ledige møtetider en dag: GET /api/app/motetider?dato=2026-12-08&kandidatId=... */
export const GET = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const sok = new URL(request.url).searchParams;
  const kandidatId = sok.get("kandidatId");
  const kandidat = kandidatId
    ? (ok(await db().from("kandidater").select("ekstern_id").eq("id", kandidatId).eq("kunde_id", kunde.id).maybeSingle()) as { ekstern_id: string } | null)
    : null;
  return Response.json(await hentMotetider(kunde, bruker, sok.get("dato") ?? "", kandidat?.ekstern_id ?? null));
});
