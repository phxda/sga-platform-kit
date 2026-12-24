import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { BuilderPage } from "@/components/report-builder/builder-page";
import { ListSkeleton } from "@/components/ui/page-skeleton";

export const metadata: Metadata = {
  title: "Custom report · Reports and Analytics · SGA Platform",
};

async function NewReport() {
  await connection();
  return <BuilderPage />;
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <NewReport />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
