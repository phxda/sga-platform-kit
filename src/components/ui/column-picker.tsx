"use client";

import { ColumnsIcon } from "@radix-ui/react-icons";
import * as Popover from "@radix-ui/react-popover";
import { Button } from "./button";
import { Checkbox } from "./checkbox";

export type ColumnChoice = {
  id: string;
  label: string;
  /** Group heading, e.g. "Custom fields". Choices without one come first. */
  group?: string;
  /** Always shown (the title column); listed but can't be turned off. */
  locked?: boolean;
};

/**
 * "Columns" menu for a table: one checkbox per column, grouped. Feature tables keep the
 * visible ids (in the URL, task 3.8) and pass them back in.
 */
export function ColumnPicker({
  choices,
  visible,
  onVisibleChange,
  label = "Columns",
}: {
  choices: ColumnChoice[];
  visible: string[];
  onVisibleChange: (visible: string[]) => void;
  label?: string;
}) {
  const groups = new Map<string, ColumnChoice[]>();
  for (const choice of choices) {
    const name = choice.group ?? "";
    groups.set(name, [...(groups.get(name) ?? []), choice]);
  }

  function toggle(id: string, on: boolean) {
    const next = on
      ? [...visible.filter((v) => v !== id), id]
      : visible.filter((v) => v !== id);
    // Visible columns follow the choices' order.
    onVisibleChange(
      choices
        .map((c) => c.id)
        .filter(
          (c) => next.includes(c) || choices.find((x) => x.id === c)?.locked,
        ),
    );
  }

  const shown = choices.filter(
    (c) => c.locked || visible.includes(c.id),
  ).length;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          size="sm"
          leadingIcon={<ColumnsIcon aria-hidden="true" />}
          aria-label={`${label}: ${shown} of ${choices.length} shown`}
        >
          {label}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          aria-label={label}
          className="z-50 max-h-[min(28rem,var(--radix-popover-content-available-height))] w-64 overflow-y-auto rounded-sheet border border-line bg-surface-raised p-3 shadow-popover"
        >
          {[...groups.entries()].map(([group, items]) => (
            <div
              key={group || "standard"}
              role="group"
              aria-label={group || "Standard columns"}
              className="flex flex-col gap-2 border-line not-first:mt-3 not-first:border-t not-first:pt-3"
            >
              {group && (
                <p className="text-caption font-semibold text-ink-muted">
                  {group}
                </p>
              )}
              {items.map((choice) => (
                <Checkbox
                  key={choice.id}
                  label={choice.label}
                  checked={choice.locked || visible.includes(choice.id)}
                  disabled={choice.locked}
                  onCheckedChange={(on) => toggle(choice.id, on)}
                />
              ))}
            </div>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
