"use client";

import { Cross2Icon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { PersonChip, CommitteeChip } from "./avatar";
import { Field, inputClass } from "./field";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Second line under the label, e.g. a title and record ID. */
  description?: string;
  /** Replaces the label in the list (the label is still what is searched). */
  render?: ReactNode;
};

/**
 * Searchable single-select following the ARIA combobox pattern: the input
 * keeps focus; arrows move the active option, Enter chooses, Esc closes.
 */
export function Combobox({
  label,
  options,
  value,
  onValueChange,
  placeholder = "Search",
  required,
  hint,
  error,
  emptyText = "No matches",
  id,
}: {
  label: string;
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  emptyText?: string;
  id?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const listId = `${fieldId}-list`;
  const selected = options.find((option) => option.value === value) ?? null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      `${option.label} ${option.description ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [options, query]);

  function choose(option: ComboboxOption) {
    onValueChange(option.value);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      setActive((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && open && filtered[active]) {
      event.preventDefault();
      choose(filtered[active]);
    } else if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
    }
  }

  const activeId = open && filtered[active] ? `${listId}-${active}` : undefined;
  const inputValue = open ? query : (selected?.label ?? "");

  return (
    <Field
      id={fieldId}
      label={label}
      required={required}
      hint={hint}
      error={error}
    >
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
        />
        <input
          ref={inputRef}
          id={fieldId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [hint && `${fieldId}-hint`, error && `${fieldId}-error`]
              .filter(Boolean)
              .join(" ") || undefined
          }
          autoComplete="off"
          placeholder={placeholder}
          value={inputValue}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className={cx(inputClass, "h-10 pr-9 pl-9")}
        />
        {selected && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onValueChange(null);
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <Cross2Icon aria-hidden="true" />
          </button>
        )}
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          hidden={!open}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-sheet border border-line bg-surface-raised p-1 shadow-popover"
        >
          {filtered.length === 0 && (
            <li
              role="presentation"
              className="px-2 py-2 text-table text-ink-muted"
            >
              {emptyText}
            </li>
          )}
          {filtered.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              // Mouse selection must not blur the input before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              onMouseMove={() => setActive(index)}
              className={cx(
                "flex cursor-pointer flex-col rounded-control px-2 py-1.5 text-table text-ink",
                index === active && "bg-surface-hover",
                option.value === value && "font-semibold",
              )}
            >
              {option.render ?? option.label}
              {option.description && (
                <span className="text-caption font-normal text-ink-muted">
                  {option.description}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Field>
  );
}

export type Assignee =
  | { kind: "member"; id: string; name: string; note?: string }
  | { kind: "committee"; id: string; name: string };

/** Mixed list of people and committees: PersonChip for one, CommitteeChip for the other. */
export function MemberOrCommitteePicker({
  label = "Responsible",
  assignees,
  value,
  onValueChange,
  ...rest
}: {
  label?: string;
  assignees: Assignee[];
  value: string | null;
  onValueChange: (id: string | null) => void;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
}) {
  const options: ComboboxOption[] = assignees.map((assignee) => ({
    value: assignee.id,
    label: assignee.name,
    render:
      assignee.kind === "member" ? (
        <PersonChip name={assignee.name} note={assignee.note} />
      ) : (
        <CommitteeChip name={assignee.name} />
      ),
  }));
  return (
    <Combobox
      label={label}
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder={
        assignees.some((a) => a.kind === "committee")
          ? "Search members and committees"
          : "Search members"
      }
      {...rest}
    />
  );
}
