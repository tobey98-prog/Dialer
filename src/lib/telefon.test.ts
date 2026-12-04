import { expect, it } from "vitest";
import { normaliserTelefon } from "./telefon";

it("gjør norske numre om til E.164", () => {
  expect(normaliserTelefon("22 33 44 55")).toBe("+4722334455");
  expect(normaliserTelefon("+47 912 34 567")).toBe("+4791234567");
  expect(normaliserTelefon("004791234567")).toBe("+4791234567");
});

it("beholder utenlandske numre", () => {
  expect(normaliserTelefon("+46 70 123 45 67")).toBe("+46701234567");
});

it("avviser ugyldige numre", () => {
  expect(normaliserTelefon("1234")).toBeNull();
  expect(normaliserTelefon("+47123")).toBeNull();
  expect(normaliserTelefon("12345678")).toBeNull(); // norske numre starter ikke på 1
  expect(normaliserTelefon("ikke et nummer")).toBeNull();
});
