import { krevApiNokkel } from "@/lib/api/tilgang";
import { ApiFeil, ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import type { Kandidat } from "@/lib/db/typer";

async function finn(kundeId: string, eksternId: string): Promise<Kandidat> {
  const kandidat = ok(
    await db().from("kandidater").select("*").eq("kunde_id", kundeId).eq("ekstern_id", eksternId).maybeSingle(),
  ) as Kandidat | null;
  if (!kandidat) throw new ApiFeil(404, "finnes_ikke", "Fant ingen kandidat med denne eksternId.");
  return kandidat;
}

/** Kandidaten med status i køen, samtalelogg og utfall. */
export const GET = rute(async (request, ctx: RouteContext<"/api/v1/kandidater/[eksternId]">) => {
  const kunde = await krevApiNokkel(request);
  const k = await finn(kunde.id, (await ctx.params).eksternId);
  const [samtaler, utfall] = await Promise.all([
    db()
      .from("samtaler")
      .select("id, bruker_id, retning, fra, til, status, startet, besvart, avsluttet, varighet_sekunder, opptak_url")
      .eq("kandidat_id", k.id)
      .order("startet", { ascending: false }),
    db()
      .from("utfall")
      .select("id, samtale_id, bruker_id, utfall, notat, ring_tilbake_tid, mote_tid, opprettet")
      .eq("kandidat_id", k.id)
      .order("opprettet", { ascending: false }),
  ]);
  return Response.json({
    id: k.id,
    eksternId: k.ekstern_id,
    telefon: k.telefon,
    status: k.status,
    antallForsok: k.antall_forsok,
    sisteForsok: k.siste_forsok,
    sisteUtfall: k.siste_utfall,
    ringTilbakeTid: k.ring_tilbake_tid,
    samtaler: ok(samtaler),
    utfall: ok(utfall),
  });
});

/** Tar kandidaten ut av køen. Samtalelogg og utfall blir liggende. */
export const DELETE = rute(async (request, ctx: RouteContext<"/api/v1/kandidater/[eksternId]">) => {
  const kunde = await krevApiNokkel(request);
  const k = await finn(kunde.id, (await ctx.params).eksternId);
  ok(
    await db()
      .from("kandidater")
      .update({ status: "ferdig", laast_av: null, laast_tid: null, ring_tilbake_tid: null, oppdatert: new Date().toISOString() })
      .eq("id", k.id),
  );
  return Response.json({ ok: true });
});
