import { randomBytes } from "node:crypto";
import { krevBruker } from "@/lib/api/tilgang";
import { ApiFeil, lesJson, ok, rute, tekst } from "@/lib/api/svar";
import { db } from "@/lib/db/klient";
import type { Kunde } from "@/lib/db/typer";
import { normaliserTelefon } from "@/lib/telefon";

async function oppsett(kunde: Kunde) {
  const [numre, lister, brukere] = await Promise.all([
    db().from("numre").select("id, nummer, etikett, type, standard, aktiv").eq("kunde_id", kunde.id).order("opprettet"),
    db().from("ringelister").select("id, navn, ekstern_id, nummer_id, opptak, aktiv").eq("kunde_id", kunde.id).order("navn"),
    db().from("brukere").select("id, navn, epost, rolle, aktiv").eq("kunde_id", kunde.id).order("navn"),
  ]);
  return {
    kunde: {
      navn: kunde.navn,
      ringetidFra: kunde.ringetid_fra.slice(0, 5),
      ringetidTil: kunde.ringetid_til.slice(0, 5),
      ringedager: kunde.ringedager,
      ringetidPaa: kunde.ringetid_paa,
      opptakStandard: kunde.opptak_standard,
      maksForsok: kunde.maks_forsok,
      hvileMinutter: kunde.hvile_minutter,
      spreForsok: kunde.spre_forsok,
      tiderUrl: kunde.tider_url,
      viderekobling: kunde.viderekobling,
      webhookUrl: kunde.webhook_url,
      harWebhookHemmelighet: Boolean(kunde.webhook_hemmelighet),
    },
    numre: ok(numre),
    ringelister: ok(lister),
    brukere: ok(brukere),
  };
}

export const GET = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  return Response.json(await oppsett(kunde));
});

/**
 * Endrer oppsettet. Alle felt er valgfrie:
 *   webhookUrl, nyWebhookHemmelighet (true), opptakStandard,
 *   nyttNummer { nummer, etikett, standard },
 *   ringeliste { id, nummerId, opptak, aktiv }
 */
export const PATCH = rute(async (request) => {
  const { kunde } = await krevBruker(request, "admin");
  const inn = await lesJson(request);
  const endring: Record<string, unknown> = {};
  let webhookHemmelighet: string | undefined;

  if ("webhookUrl" in inn) {
    const url = tekst(inn.webhookUrl);
    if (url && !/^https:\/\//.test(url)) throw new ApiFeil(400, "ugyldig_url", "Webhook-adressen må starte med https://.");
    endring.webhook_url = url;
  }
  if (inn.nyWebhookHemmelighet === true) {
    webhookHemmelighet = `whs_${randomBytes(24).toString("base64url")}`;
    endring.webhook_hemmelighet = webhookHemmelighet;
  }
  if (typeof inn.opptakStandard === "boolean") endring.opptak_standard = inn.opptakStandard;
  if ("maksForsok" in inn) {
    const n = Number(inn.maksForsok);
    if (!Number.isInteger(n) || n < 1 || n > 10) throw new ApiFeil(400, "ugyldig_forsok", "Antall forsøk må være mellom 1 og 10.");
    endring.maks_forsok = n;
  }
  if ("hvileMinutter" in inn) {
    const n = Number(inn.hvileMinutter);
    if (!Number.isInteger(n) || n < 5 || n > 10080) throw new ApiFeil(400, "ugyldig_hvile", "Tiden mellom forsøk må være mellom 5 minutter og 7 dager.");
    endring.hvile_minutter = n;
  }
  if (typeof inn.spreForsok === "boolean") endring.spre_forsok = inn.spreForsok;
  if (typeof inn.ringetidPaa === "boolean") endring.ringetid_paa = inn.ringetidPaa;
  if ("viderekobling" in inn) {
    const raa = tekst(inn.viderekobling);
    const nummer = raa ? normaliserTelefon(raa) : null;
    if (raa && !nummer) throw new ApiFeil(400, "ugyldig_telefon", "Nummeret er ikke gyldig.");
    endring.viderekobling = nummer;
  }
  if ("tiderUrl" in inn) {
    const url = tekst(inn.tiderUrl);
    if (url && !/^https:\/\//.test(url)) throw new ApiFeil(400, "ugyldig_url", "Adressen må starte med https://.");
    endring.tider_url = url;
  }
  if (Object.keys(endring).length) ok(await db().from("kunder").update(endring).eq("id", kunde.id));

  if (inn.nyttNummer && typeof inn.nyttNummer === "object") {
    const n = inn.nyttNummer as Record<string, unknown>;
    const nummer = normaliserTelefon(String(n.nummer ?? ""));
    if (!nummer) throw new ApiFeil(400, "ugyldig_telefon", "Nummeret er ikke gyldig.");
    if (n.standard === true) ok(await db().from("numre").update({ standard: false }).eq("kunde_id", kunde.id));
    ok(
      await db()
        .from("numre")
        .upsert({ kunde_id: kunde.id, nummer, etikett: tekst(n.etikett), standard: n.standard === true, aktiv: true }, { onConflict: "kunde_id,nummer" }),
    );
  }

  if (inn.ringeliste && typeof inn.ringeliste === "object") {
    const l = inn.ringeliste as Record<string, unknown>;
    const listeEndring: Record<string, unknown> = {};
    if ("nummerId" in l) listeEndring.nummer_id = tekst(l.nummerId);
    if ("opptak" in l) listeEndring.opptak = typeof l.opptak === "boolean" ? l.opptak : null;
    if (typeof l.aktiv === "boolean") listeEndring.aktiv = l.aktiv;
    if (Object.keys(listeEndring).length) {
      ok(await db().from("ringelister").update(listeEndring).eq("kunde_id", kunde.id).eq("id", String(l.id ?? "")));
    }
  }

  const oppdatert = ok(await db().from("kunder").select("*").eq("id", kunde.id).single()) as Kunde;
  // Hemmeligheten vises bare i svaret der den lages.
  return Response.json({ ...(await oppsett(oppdatert)), ...(webhookHemmelighet ? { webhookHemmelighet } : {}) });
});
