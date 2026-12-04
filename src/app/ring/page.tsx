import type { Metadata } from "next";
import Ringemodus from "./ekte";
import { PRODUKTNAVN } from "@/lib/produkt";

export const metadata: Metadata = { title: `Ring | ${PRODUKTNAVN}` };

export default function Side() {
  return <Ringemodus />;
}
