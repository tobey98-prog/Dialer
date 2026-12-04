import type { Metadata } from "next";
import { PRODUKTNAVN } from "@/lib/produkt";
import Panel from "./panel";

export const metadata: Metadata = { title: `Telefon | ${PRODUKTNAVN}`, robots: { index: false } };

export default function Side() {
  return <Panel />;
}
