"use client";

import { CheckIcon, ChevronDownIcon } from "@radix-ui/react-icons";
import * as RadixSelect from "@radix-ui/react-select";
import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Field, inputClass } from "./field";

export type SelectOption = { value: string; label: string; icon?: ReactNode };

export function Select({
  label,
  options,
  value,
  onValueChange,
  placeholder = "Select",
  required,
  hint,
  error,
  disabled,
  id,
  name,
}: {
  label: string;
  options: SelectOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  id?: string;
  name?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <Field
      id={fieldId}
      label={label}
      required={required}
      hint={hint}
      error={error}
    >
      <RadixSelect.Root
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        name={name}
        required={required}
      >
        <RadixSelect.Trigger
          id={fieldId}
          aria-invalid={error ? true : undefined}
          className={cx(
            inputClass,
            "flex h-10 items-center justify-between gap-2 text-left data-[placeholder]:text-ink-subtle",
          )}
        >
          <RadixSelect.Value placeholder={placeholder} />
          <RadixSelect.Icon>
            <ChevronDownIcon aria-hidden="true" className="text-ink-muted" />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={4}
            className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-sheet border border-line bg-surface-raised shadow-popover"
          >
            <RadixSelect.Viewport className="p-1">
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={option.value}
                  className="relative flex h-9 cursor-default items-center gap-2 rounded-control pr-8 pl-2 text-table text-ink select-none data-[highlighted]:bg-surface-hover data-[state=checked]:font-semibold"
                >
                  {option.icon}
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator className="absolute right-2">
                    <CheckIcon aria-hidden="true" />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </Field>
  );
}
