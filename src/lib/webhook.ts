import "server-only";
import { createHmac } from "node:crypto";
import { db } from "@/lib/db/klient";
import type { Kunde } from "@/lib/db/typer";

export type Hendelse = "utfall.registrert" | "samtale.avsluttet";

/**
 * Sender en hendelse til kundens system (CRM-en) og logger forsøket.
 * Signaturen ligger i headeren X-Dialer-Signatur som HMAC-SHA256 av innholdet.
 * Kaster aldri: en webhook som feiler skal ikke stoppe selgeren.
 */
export async function sendWebhook(kunde: Kunde, hendelse: Hendelse, data: Record<string, unknown>): Promise<void> {
  if (!kunde.webhook_url) return;
  const innhold = { hendelse, tidspunkt: new Date().toISOString(), data };
  const kropp = JSON.stringify(innhold);
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Dialer-Hendelse": hendelse };
  if (kunde.webhook_hemmelighet) {
    headers["X-Dialer-Signatur"] = "sha256=" + createHmac("sha256", kunde.webhook_hemmelighet).update(kropp).digest("hex");
  }

  let levert = false;
  let svarKode: number | null = null;
  let feil: string | null = null;
  try {
    const svar = await fetch(kunde.webhook_url, { method: "POST", headers, body: kropp, signal: AbortSignal.timeout(8000) });
    svarKode = svar.status;
    levert = svar.ok;
    if (!svar.ok) feil = `Svarkode ${svar.status}`;
  } catch (e) {
    feil = e instanceof Error ? e.message : String(e);
  }

  const { error } = await db().from("webhook_leveranser").insert({
    kunde_id: kunde.id,
    hendelse,
    innhold,
    levert,
    forsok: 1,
    svar_kode: svarKode,
    feil,
    sist_forsok: new Date().toISOString(),
  });
  if (error) console.error("Kunne ikke logge webhook", error.message);
}
