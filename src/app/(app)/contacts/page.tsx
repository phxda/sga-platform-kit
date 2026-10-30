import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = {
  title: "Contacts and Departments · SGA Platform",
};

export default function Page() {
  return (
    <>
      <h1 className="font-display text-title font-extrabold">
        Contacts and Departments
      </h1>
      <Panel className="mt-5">
        <EmptyState title="Nothing here yet">
          The directory of departments, administrators and stakeholders will
          appear here.
        </EmptyState>
      </Panel>
    </>
  );
}
