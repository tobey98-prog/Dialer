import type { Metadata } from "next";
import LoggInn from "./logg-inn";

export const metadata: Metadata = { title: "Logg inn | 404AI Dialer" };

export default function Side() {
  return <LoggInn />;
}
