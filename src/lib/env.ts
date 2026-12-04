import "server-only";

/** Henter en påkrevd miljøvariabel. Verdiene legges inn i Vercel, aldri i repoet. */
export function krev(navn: string): string {
  const verdi = process.env[navn];
  if (!verdi) throw new ManglerOppsett(navn);
  return verdi;
}

export class ManglerOppsett extends Error {
  constructor(public variabel: string) {
    super(`Miljøvariabelen ${variabel} mangler`);
  }
}

/** Offentlig adresse til dialeren, brukt i webhooks fra telefonileverandøren. */
export function basisUrl(request: Request): string {
  if (process.env.DIALER_BASE_URL) return process.env.DIALER_BASE_URL.replace(/\/$/, "");
  const h = request.headers;
  const vert = h.get("x-forwarded-host") ?? h.get("host");
  if (!vert) return new URL(request.url).origin;
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${vert}`;
}
