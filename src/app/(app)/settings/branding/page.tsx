import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { BrandingForm } from "@/components/settings/branding-form";
import { getLogoSrc } from "@/server/queries/settings";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = { title: "Branding · SGA Platform" };

async function Content() {
  await connection();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-title font-semibold">Branding</h1>
      <BrandingForm logoSrc={await getLogoSrc()} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
