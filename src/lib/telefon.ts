/**
 * Gjør et telefonnummer om til E.164 (+47...). Numre uten landkode regnes som norske.
 * Returnerer null hvis nummeret ikke er gyldig.
 */
export function normaliserTelefon(inn: string): string | null {
  let n = inn.replace(/[\s\-().]/g, "");
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (!n.startsWith("+")) {
    if (!/^[2-9]\d{7}$/.test(n)) return null;
    n = "+47" + n;
  }
  if (n.startsWith("+47") && !/^\+47[2-9]\d{7}$/.test(n)) return null;
  return /^\+[1-9]\d{6,14}$/.test(n) ? n : null;
}
