import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ManglerOppsett } from "@/lib/env";

export class ApiFeil extends Error {
  constructor(
    public status: number,
    public kode: string,
    melding: string,
  ) {
    super(melding);
  }
}

export function feil(status: number, kode: string, melding: string): Response {
  return Response.json({ feil: { kode, melding } }, { status });
}

/** Pakker inn en rute slik at feil alltid gir et ryddig JSON-svar. */
export function rute<A extends unknown[]>(handler: (request: Request, ...args: A) => Promise<Response>) {
  return async (request: Request, ...args: A): Promise<Response> => {
    try {
      return await handler(request, ...args);
    } catch (e) {
      unstable_rethrow(e); // Next sine egne signaler skal ikke fanges her
      if (e instanceof ApiFeil) return feil(e.status, e.kode, e.message);
      if (e instanceof ManglerOppsett) {
        console.error(e.message);
        return feil(503, "ikke_satt_opp", "Tjenesten er ikke ferdig satt opp ennå.");
      }
      console.error(e);
      return feil(500, "intern_feil", "Noe gikk galt hos oss.");
    }
  };
}

/** Leser JSON fra forespørselen, eller kaster en 400-feil. */
export async function lesJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
  throw new ApiFeil(400, "ugyldig_json", "Forespørselen må være et JSON-objekt.");
}

/** Kaster hvis databasen svarte med feil, ellers returneres dataene. */
export function ok<T>(svar: { data: T; error: { message: string } | null }): T {
  if (svar.error) throw new Error(`Databasefeil: ${svar.error.message}`);
  return svar.data;
}

export const tekst = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
