import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PrototypeBar } from "./_components/prototype-bar";

export const metadata: Metadata = {
  title: {
    template: "%s | SGA Platform",
    default: "Prototypes | SGA Platform",
  },
  robots: { index: false },
};

/**
 * Task 2.1 design prototypes: static pages with demo content for review.
 * They are not wired to data and are removed once the real screens exist.
 */
export default function PrototypesLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      <PrototypeBar />
      {children}
    </>
  );
}
