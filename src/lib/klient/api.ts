"use client";
import { supabase } from "./supabase";

export class IkkeInnlogget extends Error {}

/** Kaller dialerens API som innlogget bruker. Kaster en feil med norsk melding hvis noe går galt. */
export async function api<T = unknown>(sti: string, valg: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new IkkeInnlogget("Du er ikke logget inn.");
  const svar = await fetch(sti, {
    method: valg.method ?? (valg.body === undefined ? "GET" : "POST"),
    headers: { Authorization: `Bearer ${token}`, ...(valg.body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: valg.body === undefined ? undefined : JSON.stringify(valg.body),
  });
  const json = await svar.json().catch(() => null);
  if (svar.status === 401) throw new IkkeInnlogget(json?.feil?.melding ?? "Du må logge inn på nytt.");
  if (!svar.ok) throw new Error(json?.feil?.melding ?? `Noe gikk galt (svar ${svar.status} fra ${sti}).`);
  return json as T;
}
