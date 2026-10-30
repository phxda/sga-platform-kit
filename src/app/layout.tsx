import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HydrationMarker } from "@/components/hydration-marker";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "SGA Platform",
  description:
    "Internal operating platform for the Johns Hopkins Student Government Association.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fontVariables} h-full`}>
      <body className="min-h-full bg-canvas text-ink">
        <HydrationMarker />
        {children}
      </body>
    </html>
  );
}
