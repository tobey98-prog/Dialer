import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db/klient";
import type { Bruker, Kunde } from "@/lib/db/typer";
import { ApiFeil, ok } from "./svar";

function bearer(request: Request): string {
  const [type, verdi] = (request.headers.get("authorization") ?? "").split(" ");
  if (type?.toLowerCase() !== "bearer" || !verdi) {
    throw new ApiFeil(401, "mangler_tilgang", "Mangler Authorization-header med Bearer-nøkkel.");
  }
  return verdi;
}

export const hashNokkel = (nokkel: string) => createHash("sha256").update(nokkel).digest("hex");

/** Lager en ny API-nøkkel. Nøkkelen vises en gang og lagres bare som hash. */
export function nyNokkel(): { nokkel: string; prefiks: string; hash: string } {
  const nokkel = `dk_${randomBytes(32).toString("base64url")}`;
  return { nokkel, prefiks: nokkel.slice(0, 10), hash: hashNokkel(nokkel) };
}

async function hentKunde(id: string): Promise<Kunde> {
  const kunde = ok(await db().from("kunder").select("*").eq("id", id).maybeSingle()) as Kunde | null;
  if (!kunde) throw new ApiFeil(401, "ugyldig_tilgang", "Kunden finnes ikke.");
  return kunde;
}

/** Tilgang for eksterne systemer (CRM-en): API-nøkkel i Authorization-headeren. */
export async function krevApiNokkel(request: Request): Promise<Kunde> {
  const nokkel = bearer(request);
  const rad = ok(
    await db()
      .from("api_nokler")
      .select("id, kunde_id")
      .eq("nokkel_hash", hashNokkel(nokkel))
      .is("tilbakekalt", null)
      .maybeSingle(),
  ) as { id: string; kunde_id: string } | null;
  if (!rad) throw new ApiFeil(401, "ugyldig_nokkel", "API-nøkkelen er ugyldig eller tilbakekalt.");
  await db().from("api_nokler").update({ sist_brukt: new Date().toISOString() }).eq("id", rad.id);
  return hentKunde(rad.kunde_id);
}

/** Tilgang for innloggede brukere i dialer-appen: Supabase-token i Authorization-headeren. */
export async function krevBruker(request: Request, rolle?: "admin"): Promise<{ bruker: Bruker; kunde: Kunde }> {
  const token = bearer(request);
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) throw new ApiFeil(401, "ikke_innlogget", "Du må logge inn på nytt.");
  const bruker = ok(await db().from("brukere").select("*").eq("id", data.user.id).maybeSingle()) as Bruker | null;
  if (!bruker?.aktiv) throw new ApiFeil(403, "ingen_tilgang", "Brukeren din har ikke tilgang til dialeren.");
  if (rolle && bruker.rolle !== rolle) throw new ApiFeil(403, "krever_admin", "Dette krever administratortilgang.");
  // Noter at selgeren er pålogget, høyst en gang i halvminuttet.
  if (!bruker.sist_sett || Date.parse(bruker.sist_sett) < Date.now() - 30_000) {
    await db().from("brukere").update({ sist_sett: new Date().toISOString() }).eq("id", bruker.id);
  }
  return { bruker, kunde: await hentKunde(bruker.kunde_id) };
}
