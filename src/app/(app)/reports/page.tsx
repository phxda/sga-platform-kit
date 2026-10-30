import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = {
  title: "Reports and Analytics · SGA Platform",
};

export default function Page() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">
        Reports and Analytics
      </h1>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          Configurable reports will appear here.
        </EmptyState>
      </Panel>
    </>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
