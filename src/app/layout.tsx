import type { Metadata } from "next";
import "./globals.css";
import { PRODUKTNAVN } from "@/lib/produkt";

export const metadata: Metadata = {
  title: PRODUKTNAVN,
  description: "Power dialer fra 404AI",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nb" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
