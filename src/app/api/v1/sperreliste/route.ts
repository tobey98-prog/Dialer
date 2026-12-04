import { krevApiNokkel } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import { normaliserTelefon } from "@/lib/telefon";

function gyldig(telefon: unknown): string {
  const n = normaliserTelefon(String(telefon ?? ""));
  if (!n) throw new ApiFeil(400, "ugyldig_telefon", "telefon er ikke et gyldig nummer.");
  return n;
}

/** Legger et nummer på sperrelisten. Det blir aldri ringt, uansett liste. */
export const POST = rute(async (request) => {
  const kunde = await krevApiNokkel(request);
  const inn = await lesJson(request);
  const telefon = gyldig(inn.telefon);
  ok(await db().from("sperreliste").upsert({ kunde_id: kunde.id, telefon, grunn: tekst(inn.grunn) }));
  return Response.json({ ok: true, telefon });
});

/** Fjerner et nummer fra sperrelisten: DELETE /api/v1/sperreliste?telefon=... */
export const DELETE = rute(async (request) => {
  const kunde = await krevApiNokkel(request);
  const telefon = gyldig(new URL(request.url).searchParams.get("telefon"));
  ok(await db().from("sperreliste").delete().eq("kunde_id", kunde.id).eq("telefon", telefon));
  return Response.json({ ok: true, telefon });
});
