"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { PersonChip } from "@/components/ui/avatar";
import { Select } from "@/components/ui/select";
import { formatDate } from "@/lib/dates";
import {
  assignRelationshipOwner,
  endRelationshipOwner,
} from "@/server/actions/directory";
import type { OwnerRow } from "@/server/queries/directory";

/**
 * Relationship owners (liaisons) with their role label. Committee Leads and Leadership can
 * assign and end them; everyone else only reads.
 */
export function RelationshipOwners({
  owners,
  members,
  target,
  canAssign,
}: {
  owners: OwnerRow[];
  members: { id: string; name: string }[];
  target: { contactId: string } | { departmentId: string };
  canAssign: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [memberId, setMemberId] = useState("");
  const [roleLabel, setRoleLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  function assign(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await assignRelationshipOwner({
        memberId,
        roleLabel,
        ...target,
      });
      if (!result.ok) return setError(result.error.message);
      setMemberId("");
      setRoleLabel("");
      router.refresh();
    });
  }

  function end(id: string) {
    setError(null);
    start(async () => {
      const result = await endRelationshipOwner({ id });
      if (!result.ok) return setError(result.error.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:px-5">
      {owners.length === 0 ? (
        <p className="text-body text-ink-muted">No relationship owner yet.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="relationship-owners">
          {owners.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1"
            >
              <PersonChip name={o.memberName} />
              <span className="text-table font-semibold text-ink">
                {o.roleLabel}
              </span>
              <span className="text-caption text-ink-muted">
                since {formatDate(o.assignedAt)}
                {o.inherited ? ", through the department" : ""}
              </span>
              {canAssign && !o.inherited && (
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={pending}
                  onClick={() => end(o.id)}
                >
                  End
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAssign && (
        <form onSubmit={assign} className="flex flex-col gap-3 sm:max-w-md">
          <Select
            label="Member"
            placeholder="Choose a member"
            value={memberId}
            onValueChange={setMemberId}
            options={members.map((m) => ({ value: m.id, label: m.name }))}
          />
          <TextField
            label="Role"
            placeholder="Student Services Liaison"
            value={roleLabel}
            onChange={(e) => setRoleLabel(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-table text-ink-danger">
              {error}
            </p>
          )}
          <div>
            <Button
              type="submit"
              variant="secondary"
              disabled={pending || !memberId || !roleLabel.trim()}
            >
              Assign owner
            </Button>
          </div>
        </form>
      )}
      {!canAssign && error && (
        <p role="alert" className="text-table text-ink-danger">
          {error}
        </p>
      )}
    </div>
  );
}
