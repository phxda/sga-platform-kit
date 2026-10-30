import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = { title: "Initiatives · SGA Platform" };

export default function Page() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">Initiatives</h1>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          The central database of SGA initiatives will appear here.
        </EmptyState>
      </Panel>
    </>
  );
}
