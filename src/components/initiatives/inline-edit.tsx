"use client";

import { Pencil1Icon } from "@radix-ui/react-icons";
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  focusFirstControl,
  useFocusInvalid,
} from "@/components/forms/use-focus-invalid";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/action-result";
import { cx } from "@/lib/cx";

export type EditorApi<V> = {
  value: V;
  set: (value: V) => void;
  /** The message for a field (server field errors are keyed by path), or the first one. */
  error: (name?: string) => string | undefined;
  saving: boolean;
};

/**
 * One value on a detail page, edited where it sits (DESIGN.md "Edit in place"): the value
 * is its own click target; hover or focus shows the pencil. Saving is immediate and the
 * toast offers Undo, which saves the previous value back. People who can't edit see the
 * value only. Escape cancels; Cmd/Ctrl+Enter saves.
 */
export function InlineEdit<V>({
  label,
  canEdit,
  initial,
  display,
  editor,
  save,
  savedMessage,
  className,
  block = true,
  linked = false,
}: {
  /** Names the field: "Edit {label}". */
  label: string;
  canEdit: boolean;
  initial: V;
  display: ReactNode;
  editor: (api: EditorApi<V>) => ReactNode;
  save: (value: V) => Promise<ActionResult<unknown>>;
  savedMessage: string;
  className?: string;
  /** false: the trigger hugs its content (badges). */
  block?: boolean;
  /**
   * The display holds a link. A control may not contain another, so the edit button sits
   * behind the display instead of around it; give the link `pointer-events-auto`.
   */
  linked?: boolean;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<V>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, startSaving] = useTransition();
  const formRef = useFocusInvalid(fieldErrors);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasEditing = useRef(false);

  // Focus follows the editor: in when it opens, so Escape reaches it, and back to the value
  // when it closes, unless the person has already moved on.
  useEffect(() => {
    if (editing && !formRef.current?.contains(document.activeElement))
      focusFirstControl(formRef.current);
    if (
      !editing &&
      wasEditing.current &&
      document.activeElement === document.body
    )
      triggerRef.current?.focus();
    wasEditing.current = editing;
  }, [editing, formRef]);

  if (!canEdit) return <div className={className}>{display}</div>;

  function open() {
    setValue(initial);
    setMessage(null);
    setFieldErrors({});
    setEditing(true);
  }

  function cancel() {
    setEditing(false);
    setMessage(null);
    setFieldErrors({});
  }

  function submit() {
    const previous = initial;
    startSaving(async () => {
      const result = await save(value);
      if (!result.ok) {
        setMessage(result.error.message);
        setFieldErrors(result.error.fieldErrors ?? {});
        return;
      }
      // Together with the refreshed page, so the old value never shows beside "saved".
      startTransition(() => {
        setEditing(false);
        toast.show({
          title: savedMessage,
          onUndo: async () => {
            const undone = await save(previous);
            if (!undone.ok) {
              toast.show({
                title: "Couldn't undo",
                description: undone.error.message,
              });
            }
          },
        });
      });
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    // An open list or calendar takes the first Escape and marks it handled.
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  }

  if (editing) {
    return (
      <form
        ref={formRef}
        aria-label={`Edit ${label}`}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        onKeyDown={onKeyDown}
        noValidate
        className={cx(
          "flex flex-col gap-3 rounded-control border border-line bg-surface-sunken p-3",
          className,
        )}
      >
        {editor({
          value,
          set: (next) => {
            setValue(next);
            setFieldErrors({});
          },
          error: (name) =>
            name
              ? fieldErrors[name]?.[0]
              : (Object.values(fieldErrors)[0]?.[0] ?? undefined),
          saving,
        })}
        {message && (
          <p role="alert" className="text-table text-ink-danger">
            {message}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" variant="primary" disabled={saving}>
            {saving ? "Saving" : "Save"}
          </Button>
          <Button size="sm" variant="quiet" onClick={cancel}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  if (linked) {
    return (
      <div
        className={cx(
          "group relative -mx-2 rounded-control px-2 py-1 pr-7 transition-colors duration-150 focus-within:bg-surface-hover hover:bg-surface-hover",
          block ? "block" : "inline-flex",
          className,
        )}
      >
        <button
          ref={(node) => {
            triggerRef.current = node;
          }}
          type="button"
          onClick={open}
          aria-label={`Edit ${label}`}
          className="peer absolute inset-0 cursor-pointer rounded-control"
        />
        <div className="pointer-events-none relative">{display}</div>
        <Pencil1Icon
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 text-ink-subtle opacity-0 group-hover:opacity-100 peer-focus-visible:opacity-100"
        />
      </div>
    );
  }

  return (
    <div
      ref={(node) => {
        triggerRef.current = node;
      }}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
      className={cx(
        "group relative -mx-2 cursor-pointer rounded-control px-2 py-1 pr-7 transition-colors duration-150 hover:bg-surface-hover focus-visible:bg-surface-hover",
        block ? "block" : "inline-flex",
        className,
      )}
    >
      {/* The accessible name is "Edit status: In Progress": the action, then the value. */}
      <span className="sr-only">Edit {label}: </span>
      {display}
      <Pencil1Icon
        aria-hidden="true"
        className="absolute top-1.5 right-1.5 text-ink-subtle opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </div>
  );
}
