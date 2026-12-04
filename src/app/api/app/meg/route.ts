import { krevBruker } from "@/lib/api/tilgang";
import { ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { sjekkRingetid } from "@/lib/regler/ringetid";

/** Det dialer-appen trenger for å starte: brukeren, kunden og ringelistene. */
export const GET = rute(async (request) => {
  const { bruker, kunde } = await krevBruker(request);
  const lister = ok(
    await db().from("ringelister").select("id, navn").eq("kunde_id", kunde.id).eq("aktiv", true).order("navn"),
  ) as { id: string; navn: string }[];

  const ringelister = await Promise.all(
    lister.map(async (l) => {
      const { count } = await db()
        .from("kandidater")
        .select("id", { count: "exact", head: true })
        .eq("ringeliste_id", l.id)
        .in("status", ["ko", "ring_tilbake"]);
      return { ...l, iKo: count ?? 0 };
    }),
  );

  const ringetid = sjekkRingetid(kunde);
  return Response.json({
    bruker: { id: bruker.id, navn: bruker.navn, epost: bruker.epost, rolle: bruker.rolle },
    kunde: { id: kunde.id, navn: kunde.navn, innebygdFra: kunde.innebygd_fra ?? [] },
    ringetid: { tillatt: ringetid.tillatt, grunn: ringetid.tillatt ? null : ringetid.grunn },
    ringelister,
  });
});
