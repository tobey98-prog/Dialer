// Norske helligdager og høytidsdager. Telefonsalg er ikke tillatt disse dagene.

function paaskedag(aar: number): Date {
  // Gauss sin påskeformel (anonym gregoriansk algoritme)
  const a = aar % 19;
  const b = Math.floor(aar / 100);
  const c = aar % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const maaned = Math.floor((h + l - 7 * m + 114) / 31);
  const dag = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(aar, maaned - 1, dag));
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pluss(d: Date, dager: number): string {
  return iso(new Date(d.getTime() + dager * 86_400_000));
}

/** Alle helligdager i et år, som datoer på formen YYYY-MM-DD. */
export function helligdager(aar: number): Set<string> {
  const p = paaskedag(aar);
  return new Set([
    `${aar}-01-01`, // første nyttårsdag
    pluss(p, -3), // skjærtorsdag
    pluss(p, -2), // langfredag
    pluss(p, 0), // første påskedag
    pluss(p, 1), // andre påskedag
    `${aar}-05-01`, // arbeidernes dag
    `${aar}-05-17`, // grunnlovsdagen
    pluss(p, 39), // Kristi himmelfartsdag
    pluss(p, 49), // første pinsedag
    pluss(p, 50), // andre pinsedag
    `${aar}-12-25`, // første juledag
    `${aar}-12-26`, // andre juledag
  ]);
}

export function erHelligdag(dato: string): boolean {
  return helligdager(Number(dato.slice(0, 4))).has(dato);
}
