"use client";

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { cx } from "@/lib/cx";

export const inputClass =
  "w-full rounded-control border border-line-strong bg-surface px-3 text-body text-ink placeholder:text-ink-subtle hover:border-ink-muted disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-ink-danger";

/** Label above, control, then hint and error below. Wires the ids for you. */
export function Field({
  id,
  label,
  required = false,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-table font-semibold text-ink">
        {label}
        {required && (
          <span className="font-normal text-ink-muted"> (required)</span>
        )}
      </label>
      {children}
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
    </div>
  );
}

type CommonProps = {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
};

function describedBy(id: string, hint: ReactNode, error: ReactNode) {
  const ids = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

export const TextField = forwardRef<
  HTMLInputElement,
  CommonProps & Omit<InputHTMLAttributes<HTMLInputElement>, "required">
>(function TextField(
  { label, hint, error, required, id, className, ...rest },
  ref,
) {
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
      <input
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cx(inputClass, "h-10", className)}
        {...rest}
      />
    </Field>
  );
});

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  CommonProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "required">
>(function TextArea(
  { label, hint, error, required, id, className, rows = 4, ...rest },
  ref,
) {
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
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cx(inputClass, "resize-y py-2", className)}
        {...rest}
      />
    </Field>
  );
});
