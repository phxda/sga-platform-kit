import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = {
  title: "Calendar and Follow-Ups · SGA Platform",
};

export default function Page() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">
        Calendar and Follow-Ups
      </h1>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          Deadlines, meetings and follow-ups will appear here.
        </EmptyState>
      </Panel>
    </>
  );
}
