import { describe, expect, it } from "vitest";
import { helligdager } from "./helligdager";
import { sjekkRingetid } from "./ringetid";

const regler = { tidssone: "Europe/Oslo", ringetid_fra: "09:00:00", ringetid_til: "21:00:00", ringedager: [1, 2, 3, 4, 5] };
const tillatt = (iso: string) => sjekkRingetid(regler, new Date(iso)).tillatt;

describe("ringetider", () => {
  it("tillater virkedager mellom 09 og 21 norsk tid", () => {
    expect(tillatt("2026-12-04T09:00:00+01:00")).toBe(true); // fredag
    expect(tillatt("2026-12-04T20:59:00+01:00")).toBe(true);
  });
  it("stopper før 09 og fra 21", () => {
    expect(tillatt("2026-12-04T08:59:00+01:00")).toBe(false);
    expect(tillatt("2026-12-04T21:00:00+01:00")).toBe(false);
  });
  it("bruker norsk tid også om sommeren", () => {
    expect(tillatt("2026-06-15T07:30:00Z")).toBe(true); // 09:30 i Oslo
    expect(tillatt("2026-06-15T06:30:00Z")).toBe(false); // 08:30 i Oslo
  });
  it("stopper lørdag og søndag", () => {
    expect(tillatt("2026-12-05T12:00:00+01:00")).toBe(false);
    expect(tillatt("2026-12-06T12:00:00+01:00")).toBe(false);
  });
  it("stopper helligdager på virkedager", () => {
    expect(tillatt("2026-12-25T12:00:00+01:00")).toBe(false); // første juledag, fredag
    expect(tillatt("2026-04-02T12:00:00+02:00")).toBe(false); // skjærtorsdag
    expect(tillatt("2026-05-14T12:00:00+02:00")).toBe(false); // Kristi himmelfartsdag
    expect(tillatt("2026-05-25T12:00:00+02:00")).toBe(false); // andre pinsedag
  });
});

describe("helligdager", () => {
  it("regner ut påsken riktig", () => {
    expect(helligdager(2026).has("2026-04-05")).toBe(true); // første påskedag 2026
    expect(helligdager(2027).has("2027-03-28")).toBe(true); // første påskedag 2027
    expect(helligdager(2027).has("2027-03-26")).toBe(true); // langfredag 2027
  });
});

it("uten ringetid kan det ringes når som helst", () => {
  const sondagKveld = new Date("2026-12-06T21:30:00Z");
  const regler = { tidssone: "Europe/Oslo", ringetid_fra: "08:00", ringetid_til: "16:00", ringedager: [1, 2, 3, 4, 5] };
  expect(sjekkRingetid(regler, sondagKveld).tillatt).toBe(false);
  expect(sjekkRingetid({ ...regler, ringetid_paa: false }, sondagKveld).tillatt).toBe(true);
});
