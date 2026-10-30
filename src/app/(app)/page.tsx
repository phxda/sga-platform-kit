import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = { title: "Home Dashboard · SGA Platform" };

export default function HomePage() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">Home Dashboard</h1>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          An overview of SGA activity, progress and items needing attention will
          appear here.
        </EmptyState>
      </Panel>
    </>
  );
}
