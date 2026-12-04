import { krevBruker } from "@/lib/api/tilgang";
import { ok, rute } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";

/** Trekker tilbake en API-nøkkel. Den slutter å virke med en gang. */
export const DELETE = rute(async (request, ctx: RouteContext<"/api/app/admin/nokler/[id]">) => {
  const { kunde } = await krevBruker(request, "admin");
  ok(
    await db()
      .from("api_nokler")
      .update({ tilbakekalt: new Date().toISOString() })
      .eq("kunde_id", kunde.id)
      .eq("id", (await ctx.params).id),
  );
  return Response.json({ ok: true });
});
