import type { Metadata } from "next";
import Oppsett from "./oppsett";
import { PRODUKTNAVN } from "@/lib/produkt";

export const metadata: Metadata = { title: `Oppsett | ${PRODUKTNAVN}` };

export default function Side() {
  return <Oppsett />;
}
