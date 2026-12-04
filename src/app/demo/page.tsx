import type { Metadata } from "next";
import Demo from "./demo";
import { PRODUKTNAVN } from "@/lib/produkt";

export const metadata: Metadata = { title: `Demo | ${PRODUKTNAVN}`, robots: { index: false } };

export default function Side() {
  return <Demo />;
}
