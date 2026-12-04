import type { Metadata } from "next";
import LoggInn from "./logg-inn";
import { PRODUKTNAVN } from "@/lib/produkt";

export const metadata: Metadata = { title: `Logg inn | ${PRODUKTNAVN}` };

export default function Side() {
  return <LoggInn />;
}
