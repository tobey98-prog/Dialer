import { expect, it } from "vitest";
import { lokalTilDato, nesteForsokTid, standardtider } from "./forsok";

const regler = { tidssone: "Europe/Oslo", ringetid_fra: "08:00", ringetid_til: "16:00", ringedager: [1, 2, 3, 4, 5], hvile_minutter: 120, spre_forsok: true };

it("gjør lokal tid om til riktig øyeblikk, sommer og vinter", () => {
  expect(lokalTilDato("2026-12-07", "09:00", "Europe/Oslo").toISOString()).toBe("2026-12-07T08:00:00.000Z");
  expect(lokalTilDato("2026-07-01", "09:00", "Europe/Oslo").toISOString()).toBe("2026-07-01T07:00:00.000Z");
});

it("første forsøk uten svar kommer tilbake etter hviletiden", () => {
  const naa = new Date("2026-12-07T09:00:00Z"); // mandag 10:00
  expect(nesteForsokTid(naa, 1, regler).toISOString()).toBe("2026-12-07T11:00:00.000Z");
});

it("senere forsøk flyttes til neste ringedag, på den andre halvdelen av dagen", () => {
  // Mandag 10:00 lokal tid: neste forsøk tirsdag 13:00.
  expect(nesteForsokTid(new Date("2026-12-07T09:00:00Z"), 2, regler).toISOString()).toBe("2026-12-08T12:00:00.000Z");
  // Fredag 14:30 lokal tid: neste forsøk mandag 08:00.
  expect(nesteForsokTid(new Date("2026-12-04T13:30:00Z"), 2, regler).toISOString()).toBe("2026-12-07T07:00:00.000Z");
});

it("uten spredning gjelder bare hviletiden", () => {
  const naa = new Date("2026-12-07T09:00:00Z");
  expect(nesteForsokTid(naa, 3, { ...regler, spre_forsok: false }).toISOString()).toBe("2026-12-07T11:00:00.000Z");
});

it("standardtider gir halvtimer i ringetiden og ingenting i helgen", () => {
  const naa = new Date("2026-12-04T10:00:00Z");
  const mandag = standardtider("2026-12-07", regler, naa);
  expect(mandag[0]).toBe("2026-12-07T07:00:00.000Z");
  expect(mandag).toHaveLength(16);
  expect(standardtider("2026-12-05", regler, naa)).toEqual([]);
  // Samme dag: bare tider fram i tid.
  expect(standardtider("2026-12-04", regler, new Date("2026-12-04T13:20:00Z"))).toEqual(["2026-12-04T14:00:00.000Z", "2026-12-04T14:30:00.000Z"]);
});
