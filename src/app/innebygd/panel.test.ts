import { expect, it } from "vitest";
import { erTillatt } from "./panel";

it("godtar bare adresser på listen", () => {
  const liste = ["https://404ai.no", "https://*.lovable.app/"];
  expect(erTillatt("https://404ai.no", liste)).toBe(true);
  expect(erTillatt("https://id-preview--abc.lovable.app", liste)).toBe(true);
  expect(erTillatt("https://lovable.app", liste)).toBe(false);
  expect(erTillatt("http://404ai.no", liste)).toBe(false);
  expect(erTillatt("https://404ai.no.ond.no", liste)).toBe(false);
  expect(erTillatt("https://ondlovable.app", liste)).toBe(false);
  expect(erTillatt("https://404ai.no", [])).toBe(false);
});
