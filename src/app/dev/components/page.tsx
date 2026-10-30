import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { devToolsAllowed } from "@/lib/dev-tools";
import { Gallery } from "./gallery";

export const metadata: Metadata = {
  title: "Components",
  robots: { index: false },
};

async function Guarded() {
  // Read APP_ENV on every request, so a build made for one environment can't expose this page in another.
  await connection();
  if (!devToolsAllowed(process.env)) notFound();
  return <Gallery />;
}

/** Every component in every state, in both themes. Local development only. */
export default function ComponentsPage() {
  return (
    <Suspense fallback={null}>
      <Guarded />
    </Suspense>
  );
}
