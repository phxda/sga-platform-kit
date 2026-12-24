"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import {
  clearDraft,
  draftKey,
  readDraft,
  sameValues,
  writeDraft,
  type DraftValues,
} from "@/lib/form-draft";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useFocusInvalid } from "./use-focus-invalid";

export type FormApi<V extends DraftValues> = {
  values: V;
  /** Props for TextField, TextArea and similar: `<TextField label="Title" {...form.field("title")} />`. */
  field: (name: keyof V & string) => {
    name: string;
    value: string;
    error: string | undefined;
    onChange: (event: { target: { value: string } }) => void;
    onBlur: () => void;
  };
  setValue: (name: keyof V & string, value: unknown) => void;
  error: (name: string) => string | undefined;
  saving: boolean;
};

export type RecordFormProps<In extends DraftValues, Out, T> = {
  /** Identifies the form in the draft key, e.g. "initiative". */
  formId: string;
  /** The record being edited; leave out when creating. */
  recordId?: string;
  schema: z.ZodType<Out, In>;
  defaultValues: In;
  /** Calls the Server Action. Receives the parsed values. */
  onSave: (values: Out) => Promise<ActionResult<T>>;
  /** Runs at once, before the server answers, so lists can show the change. */
  onOptimistic?: (values: Out) => void;
  /** Runs when the save fails, to undo `onOptimistic`. */
  onRollback?: () => void;
  /** Reverses a saved change. Offered as Undo on the toast. */
  onUndo?: (data: T) => Promise<ActionResult<unknown>>;
  onSaved?: (data: T) => void;
  /** The toast after a save; a function can name what was saved. */
  savedMessage: string | ((data: T) => string);
  submitLabel?: string;
  /** Milliseconds between the last keystroke and the draft being stored. */
  draftDelay?: number;
  /** Adds a Cancel button beside the submit button. */
  onCancel?: () => void;
  /** Keeps the buttons at the bottom of a scrolling container (a sheet). */
  stickyActions?: boolean;
  children: (form: FormApi<In>) => ReactNode;
};

export function RecordForm<In extends DraftValues, Out, T>({
  formId,
  recordId,
  schema,
  defaultValues,
  onSave,
  onOptimistic,
  onRollback,
  onUndo,
  onSaved,
  savedMessage,
  submitLabel = "Save",
  draftDelay = 500,
  onCancel,
  stickyActions = false,
  children,
}: RecordFormProps<In, Out, T>) {
  const toast = useToast();
  const key = draftKey(formId, recordId);
  const [baseline, setBaseline] = useState<DraftValues>(defaultValues);
  const [values, setValues] = useState<In>(defaultValues);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]>>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [failedFields, setFailedFields] = useState<object>({});
  const formRef = useFocusInvalid(failedFields);
  const [saving, setSaving] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [restored, setRestored] = useState(false);
  const skipNextDraftWrite = useRef(true);
  const done = useRef(false);

  // Restore a draft once, after mount (localStorage does not exist on the server).
  useEffect(() => {
    const draft = readDraft(key);
    if (draft && !sameValues(draft, baseline)) {
      // Syncing from an external system (localStorage) after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValues({ ...(defaultValues as DraftValues), ...draft } as In);
      setRestored(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const dirty = !sameValues(values, baseline);

  // Store the draft shortly after the last change.
  useEffect(() => {
    if (skipNextDraftWrite.current) {
      skipNextDraftWrite.current = false;
      return;
    }
    if (done.current) return;
    if (!dirty) {
      clearDraft(key);
      return;
    }
    const timer = setTimeout(() => {
      if (!done.current && writeDraft(key, values)) setDraftSaved(true);
    }, draftDelay);
    return () => clearTimeout(timer);
  }, [values, dirty, key, draftDelay]);

  // Warn before the tab closes or a link leaves the page with unsaved edits.
  useEffect(() => {
    if (!dirty || saving) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor || anchor.getAttribute("target") === "_blank") return;
      const href = anchor.getAttribute("href") ?? "";
      if (href.startsWith("#")) return;
      if (
        !window.confirm(
          "You have unsaved changes. Your draft is kept on this device. Leave anyway?",
        )
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, saving]);

  const issues = (() => {
    const result = schema.safeParse(values);
    const map: Record<string, string> = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const path = issue.path.map(String).join(".") || "form";
        map[path] ??= issue.message;
      }
    }
    return map;
  })();

  const error = useCallback(
    (name: string) => {
      const server = serverErrors[name]?.[0];
      if (server) return server;
      return submitted || touched.has(name) ? issues[name] : undefined;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverErrors, submitted, touched, values],
  );

  const setValue = useCallback((name: string, value: unknown) => {
    setValues((current) => ({ ...current, [name]: value }));
    setDraftSaved(false);
    setServerErrors((current) => {
      if (!current[name]) return current;
      const rest = { ...current };
      delete rest[name];
      return rest;
    });
  }, []);

  const form: FormApi<In> = {
    values,
    setValue: setValue as FormApi<In>["setValue"],
    error,
    saving,
    field: (name) => ({
      name,
      value: String((values as DraftValues)[name] ?? ""),
      error: error(name),
      onChange: (event) => setValue(name, event.target.value),
      onBlur: () => setTouched((current) => new Set(current).add(name)),
    }),
  };

  /** Names the problem when there is one, counts them when there are more. */
  function showFailure(message: string, fields: string[]) {
    setFailedFields({ ...fields });
    setFormError(
      fields.length > 1 ? `${fields.length} fields need attention.` : message,
    );
  }

  async function submit() {
    if (saving) return;
    setSubmitted(true);
    setFormError(null);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      showFailure(
        parsed.error.issues[0]?.message ?? "Check the highlighted fields.",
        Object.keys(issues),
      );
      return;
    }
    // Store the draft now, so a failed save never loses what was typed.
    if (dirty) writeDraft(key, values);
    setSaving(true);
    onOptimistic?.(parsed.data);
    const result = await onSave(parsed.data);
    setSaving(false);
    if (!result.ok) {
      // Keep everything the person typed; show what went wrong.
      onRollback?.();
      setServerErrors(result.error.fieldErrors ?? {});
      showFailure(
        result.error.message,
        Object.keys(result.error.fieldErrors ?? {}),
      );
      return;
    }
    done.current = true;
    clearDraft(key);
    setBaseline(values as DraftValues);
    setDraftSaved(false);
    setRestored(false);
    const data = result.data;
    toast.show({
      title:
        typeof savedMessage === "function" ? savedMessage(data) : savedMessage,
      onUndo: onUndo
        ? async () => {
            const undone = await onUndo(data);
            if (!undone.ok) {
              toast.show({
                title: "Couldn't undo",
                description: undone.error.message,
              });
            }
          }
        : undefined,
    });
    onSaved?.(data);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  }

  function discardDraft() {
    clearDraft(key);
    setValues(baseline as In);
    setRestored(false);
    setDraftSaved(false);
    setTouched(new Set());
    setSubmitted(false);
    setFormError(null);
    setServerErrors({});
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      noValidate
      className="flex flex-col gap-4"
    >
      {restored && (
        <p
          role="status"
          className="flex items-center gap-3 rounded-control border border-line bg-surface-sunken px-3 py-2 text-caption text-ink-muted"
        >
          Restored your unsaved draft.
          <button
            type="button"
            onClick={discardDraft}
            className="font-semibold text-ink-link underline"
          >
            Discard draft
          </button>
        </p>
      )}
      {children(form)}
      {formError && (
        <p role="alert" className="text-table text-ink-danger">
          {formError}
        </p>
      )}
      <div
        className={
          stickyActions
            ? "sticky bottom-0 z-10 -mx-4 -mb-4 flex items-center gap-3 border-t border-line bg-surface-raised px-4 py-3 sm:-mx-5 sm:px-5"
            : "flex items-center gap-3"
        }
      >
        <Button type="submit" variant="primary" disabled={saving} kbd="⌘↵">
          {saving ? "Saving" : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span
          role="status"
          aria-live="polite"
          className="text-caption text-ink-muted"
        >
          {draftSaved ? "Draft saved" : ""}
        </span>
      </div>
    </form>
  );
}
