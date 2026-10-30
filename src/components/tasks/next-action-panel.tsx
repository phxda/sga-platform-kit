import { Panel, PanelHeading } from "@/components/ui/panel";
import { AddNextAction } from "./add-next-action";

/** A "Next actions" panel for a record page, holding the inline Add next action form. */
export function NextActionPanel({
  members,
  defaultOwnerId,
  link,
  canAdd,
}: {
  members: { id: string; name: string }[];
  defaultOwnerId: string | null;
  link?: { initiativeId?: string; communicationId?: string };
  canAdd: boolean;
}) {
  if (!canAdd) return null;
  return (
    <Panel aria-labelledby="next-actions">
      <PanelHeading id="next-actions">Next actions</PanelHeading>
      <AddNextAction
        members={members}
        defaultOwnerId={defaultOwnerId}
        link={link}
        canAdd={canAdd}
      />
    </Panel>
  );
}
