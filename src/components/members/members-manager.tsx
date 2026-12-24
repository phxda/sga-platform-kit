"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useFocusInvalid } from "@/components/forms/use-focus-invalid";
import {
  buttonClass,
  controlClass,
  fieldClass,
  secondaryButtonClass,
} from "@/components/auth/auth-shell";
import { Panel, PanelHeading } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import type { ActionResult } from "@/lib/action-result";
import { formatDate } from "@/lib/dates";
import type { StatusKind } from "@/lib/status-kinds";
import {
  inviteMember,
  resendInvitation,
  revokeInvitation,
  setMemberStatus,
  type InviteResult,
} from "@/server/actions/invitations";

type PositionOption = {
  id: string;
  name: string;
  tier: string;
  requires_committee: boolean;
  requires_class_year: boolean;
};
type CommitteeOption = { id: string; name: string };
type InvitationRow = {
  id: string;
  email: string;
  expiresAt: string;
  lastSentAt: string;
  sendCount: number;
  status: "pending" | "expired" | "accepted" | "revoked";
  positions: string[];
};
type MemberRow = {
  id: string;
  email: string;
  name: string | null;
  status: "invited" | "active" | "deactivated";
  positions: string[];
};

const INVITATION_BADGE: Record<
  InvitationRow["status"],
  { kind: StatusKind; label: string }
> = {
  pending: { kind: "planned", label: "Pending" },
  expired: { kind: "attention", label: "Expired" },
  accepted: { kind: "done", label: "Accepted" },
  revoked: { kind: "discontinued", label: "Revoked" },
};

type Selection = { committeeId: string; classYear: string };

export function MembersManager({
  options,
  invitations,
  members,
  currentMemberId,
}: {
  options: { positions: PositionOption[]; committees: CommitteeOption[] };
  invitations: InvitationRow[];
  members: MemberRow[];
  currentMemberId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Record<string, Selection>>({});
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
    link?: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const formRef = useFocusInvalid(fieldErrors);

  function report(
    result: ActionResult<InviteResult | unknown>,
    okText: string,
  ) {
    if (!result.ok) {
      setNotice({ kind: "error", text: result.error.message });
      setFieldErrors(result.error.fieldErrors ?? {});
      return false;
    }
    setFieldErrors({});
    const data = result.data as Partial<InviteResult>;
    setNotice({
      kind: "ok",
      text:
        data.emailSent === false
          ? `${okText} The email could not be sent, so use Resend to try again.`
          : okText,
      link: data.devLink,
    });
    return true;
  }

  function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const positions = Object.entries(selected).map(([positionId, s]) => ({
      positionId,
      committeeId: s.committeeId || undefined,
      classYear: s.classYear || undefined,
    }));
    startTransition(async () => {
      const result = await inviteMember({
        email: data.get("email"),
        fullName: data.get("fullName"),
        positions,
      });
      if (report(result, `Invitation sent to ${String(data.get("email"))}.`)) {
        form.reset();
        setSelected({});
      }
    });
  }

  function toggle(position: PositionOption, checked: boolean) {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[position.id] = { committeeId: "", classYear: "" };
      else delete next[position.id];
      return next;
    });
  }

  function update(id: string, patch: Partial<Selection>) {
    setSelected((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  }

  return (
    <>
      {/* Out of the layout while empty, so the page leaves no gap for it. */}
      <div aria-live="polite" className={notice ? undefined : "sr-only"}>
        {notice && (
          <p
            role={notice.kind === "error" ? "alert" : "status"}
            data-testid="notice"
            className={`rounded-control border px-3 py-2 text-body ${
              notice.kind === "error"
                ? "border-danger text-ink-danger"
                : "border-line-strong text-ink"
            }`}
          >
            {notice.text}
            {notice.link && (
              <>
                {" "}
                Local only:{" "}
                <a
                  data-testid="dev-invite-link"
                  href={notice.link}
                  className="break-all text-ink-link underline"
                >
                  {notice.link}
                </a>
              </>
            )}
          </p>
        )}
      </div>

      <section
        aria-labelledby="invite-heading"
        className="rounded-panel border border-line bg-surface p-4 sm:p-5"
      >
        <h2
          id="invite-heading"
          className="font-display text-section font-semibold"
        >
          Invite someone
        </h2>
        <form
          ref={formRef}
          onSubmit={onInvite}
          className="mt-4 flex flex-col gap-4"
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="invite-email"
                className="text-table font-semibold"
              >
                Email
              </label>
              <input
                id="invite-email"
                name="email"
                type="email"
                required
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={
                  fieldErrors.email ? "invite-email-error" : undefined
                }
                className={fieldClass}
              />
              {fieldErrors.email && (
                <p
                  id="invite-email-error"
                  className="text-table text-ink-danger"
                >
                  {fieldErrors.email[0]}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="invite-name" className="text-table font-semibold">
                Name (optional)
              </label>
              <input
                id="invite-name"
                name="fullName"
                autoComplete="off"
                className={fieldClass}
              />
            </div>
          </div>

          <fieldset
            aria-invalid={fieldErrors.positions ? true : undefined}
            className="flex flex-col gap-2"
          >
            <legend className="text-table font-semibold">Positions</legend>
            {options.positions.map((position) => {
              const choice = selected[position.id];
              return (
                <div
                  key={position.id}
                  className="flex flex-wrap items-center gap-3"
                >
                  <label className="flex items-center gap-2 text-body">
                    <input
                      type="checkbox"
                      checked={!!choice}
                      onChange={(e) => toggle(position, e.target.checked)}
                    />
                    {position.name}
                  </label>
                  {choice && position.requires_committee && (
                    <select
                      aria-label={`Committee for ${position.name}`}
                      value={choice.committeeId}
                      onChange={(e) =>
                        update(position.id, { committeeId: e.target.value })
                      }
                      className={`${controlClass} w-auto`}
                    >
                      <option value="">Choose a committee</option>
                      {options.committees.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {choice && position.requires_class_year && (
                    <input
                      aria-label={`Class year for ${position.name}`}
                      inputMode="numeric"
                      placeholder="Class year, e.g. 2028"
                      value={choice.classYear}
                      onChange={(e) =>
                        update(position.id, { classYear: e.target.value })
                      }
                      className={`${controlClass} w-auto`}
                    />
                  )}
                </div>
              );
            })}
            {options.positions.length === 0 && (
              <p className="text-body text-ink-muted">
                No positions exist yet. Add positions in Settings first.
              </p>
            )}
            {fieldErrors.positions && (
              <p className="text-table text-ink-danger">
                {fieldErrors.positions[0]}
              </p>
            )}
          </fieldset>

          <div>
            <button type="submit" disabled={pending} className={buttonClass}>
              {pending ? "Sending…" : "Send invitation"}
            </button>
          </div>
        </form>
      </section>

      <Panel aria-labelledby="invitations-heading">
        <PanelHeading
          id="invitations-heading"
          aside={
            invitations.length > 0 ? (
              <span className="tabular-nums">{invitations.length}</span>
            ) : undefined
          }
        >
          Invitations
        </PanelHeading>
        {invitations.length === 0 ? (
          <p className="px-4 py-3 text-table text-ink-muted sm:px-5">
            No invitations yet. Invitations you send appear here until they are
            accepted, with Resend and Revoke.
          </p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-table text-ink max-md:block">
              <thead className="max-md:sr-only">
                <tr className="border-b border-line">
                  <th
                    scope="col"
                    className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                  >
                    Email
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                  >
                    Positions
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                  >
                    Expires
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                  >
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="max-md:block">
                {invitations.map((inv) => (
                  <tr
                    key={inv.id}
                    className="border-b border-line align-top last:border-b-0 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1.5 max-md:px-4 max-md:py-3"
                    data-testid={`invitation-${inv.email}`}
                  >
                    <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                      {inv.email}
                    </td>
                    <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                      {inv.positions.join("; ")}
                    </td>
                    <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                      <StatusBadge
                        kind={INVITATION_BADGE[inv.status].kind}
                        label={INVITATION_BADGE[inv.status].label}
                      />
                    </td>
                    <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                      <span className="text-ink-muted md:hidden">Expires </span>
                      <span className="tabular-nums">
                        {formatDate(inv.expiresAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3 sm:pr-5 max-md:basis-full max-md:p-0">
                      {(inv.status === "pending" ||
                        inv.status === "expired") && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                report(
                                  await resendInvitation({
                                    invitationId: inv.id,
                                  }),
                                  `Invitation resent to ${inv.email}.`,
                                );
                              })
                            }
                          >
                            Resend
                          </button>
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={pending}
                            onClick={() =>
                              startTransition(async () => {
                                report(
                                  await revokeInvitation({
                                    invitationId: inv.id,
                                  }),
                                  `Invitation to ${inv.email} revoked.`,
                                );
                              })
                            }
                          >
                            Revoke
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel aria-labelledby="members-heading">
        <PanelHeading
          id="members-heading"
          aside={<span className="tabular-nums">{members.length}</span>}
        >
          Members
        </PanelHeading>
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-table text-ink max-md:block">
            <thead className="max-md:sr-only">
              <tr className="border-b border-line">
                <th
                  scope="col"
                  className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                >
                  Name
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                >
                  Positions
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 font-semibold text-ink-muted first:sm:pl-5"
                >
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {members.map((m) => (
                <tr
                  key={m.id}
                  className="border-b border-line align-top last:border-b-0 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1.5 max-md:px-4 max-md:py-3"
                  data-testid={`member-${m.email}`}
                >
                  <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                    {m.name}
                    <span className="block text-caption text-ink-muted">
                      {m.email}
                    </span>
                  </td>
                  <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                    {m.positions.join("; ")}
                  </td>
                  <td className="px-4 py-3 first:sm:pl-5 max-md:p-0 max-md:first:basis-full">
                    {m.status === "active" ? (
                      <StatusBadge kind="active" label="Active" />
                    ) : (
                      <StatusBadge kind="paused" label="Deactivated" />
                    )}
                  </td>
                  <td className="px-4 py-3 sm:pr-5 max-md:basis-full max-md:p-0">
                    {m.id !== currentMemberId && (
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            const status =
                              m.status === "active" ? "deactivated" : "active";
                            report(
                              await setMemberStatus({ memberId: m.id, status }),
                              status === "deactivated"
                                ? `${m.name ?? m.email} deactivated. Their records are kept.`
                                : `${m.name ?? m.email} reactivated.`,
                            );
                          })
                        }
                      >
                        {m.status === "active" ? "Deactivate" : "Reactivate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
