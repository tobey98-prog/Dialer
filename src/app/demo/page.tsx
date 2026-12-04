import type { Metadata } from "next";
import Demo from "./demo";

export const metadata: Metadata = { title: "Demo | 404AI Dialer", robots: { index: false } };

export default function Side() {
  return <Demo />;
}
