"use client";

import { CheckIcon } from "@radix-ui/react-icons";
import * as RadixCheckbox from "@radix-ui/react-checkbox";
import { useId, type ReactNode } from "react";

export function Checkbox({
  label,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  hint,
  name,
  id,
}: {
  label: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  hint?: ReactNode;
  name?: string;
  id?: string;
}) {
  const autoId = useId();
  const checkId = id ?? autoId;
  return (
    <div className="flex items-start gap-2.5">
      <RadixCheckbox.Root
        id={checkId}
        name={name}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={(value) => onCheckedChange?.(value === true)}
        disabled={disabled}
        aria-describedby={hint ? `${checkId}-hint` : undefined}
        className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] border border-line-strong bg-surface text-on-brand transition-colors duration-150 hover:border-ink-muted data-[state=checked]:border-brand data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RadixCheckbox.Indicator>
          <CheckIcon aria-hidden="true" />
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <div className="flex flex-col">
        <label htmlFor={checkId} className="text-table text-ink">
          {label}
        </label>
        {hint && (
          <span id={`${checkId}-hint`} className="text-caption text-ink-muted">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}
