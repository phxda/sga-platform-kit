import type { Metadata } from "next";
import { people } from "../_components/data";
import { InitiativeView } from "../_components/initiative-view";
import { PrototypeShell } from "../_components/shell";

export const metadata: Metadata = { title: "Initiative prototype" };

export default function InitiativePrototype() {
  return (
    <PrototypeShell current="initiatives" user={people.maya} notifications={1}>
      <InitiativeView />
    </PrototypeShell>
  );
}
