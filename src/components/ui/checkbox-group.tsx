"use client";

import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Checkbox } from "./checkbox";

export type CheckboxGroupOption = { value: string; label: string };

/**
 * Several choices from a short list: a fieldset whose legend reads like a field label,
 * one checkbox per option. Used for multi-select fields and "any of" filters.
 */
export function CheckboxGroup({
  label,
  options,
  value,
  onValueChange,
  required,
  hint,
  error,
  columns = 1,
  className,
}: {
  label: string;
  options: CheckboxGroupOption[];
  value: string[];
  onValueChange: (value: string[]) => void;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Two columns from 640px for longer lists. */
  columns?: 1 | 2;
  className?: string;
}) {
  const id = useId();
  const describedBy =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;

  function toggle(option: string, checked: boolean) {
    const next = checked
      ? [...value.filter((v) => v !== option), option]
      : value.filter((v) => v !== option);
    // Keep the options' order so the same choice always reads the same way.
    onValueChange(options.map((o) => o.value).filter((v) => next.includes(v)));
  }

  return (
    <fieldset
      aria-describedby={describedBy}
      aria-invalid={error ? true : undefined}
      className={cx("flex min-w-0 flex-col gap-1.5", className)}
    >
      <legend className="mb-1.5 text-table font-semibold text-ink">
        {label}
        {required && (
          <span className="font-normal text-ink-muted"> (required)</span>
        )}
      </legend>
      <div
        className={cx(
          "grid gap-x-4 gap-y-2",
          columns === 2 && "sm:grid-cols-2",
        )}
      >
        {options.map((option) => (
          <Checkbox
            key={option.value}
            label={option.label}
            checked={value.includes(option.value)}
            onCheckedChange={(checked) => toggle(option.value, checked)}
          />
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-caption text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-caption text-ink-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
