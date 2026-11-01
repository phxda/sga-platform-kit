"use client";

import * as RadixTabs from "@radix-ui/react-tabs";
import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export type TabItem = { value: string; label: string; content: ReactNode };

/** Compact text tabs; the selected tab sits on `surface-selected`. */
export function Tabs({
  items,
  label,
  value,
  defaultValue,
  onValueChange,
}: {
  items: TabItem[];
  /** Accessible name of the tab list. */
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <RadixTabs.Root
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      onValueChange={onValueChange}
    >
      <RadixTabs.List
        aria-label={label}
        className="flex flex-wrap gap-1 border-b border-line"
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            className="-mb-px h-9 rounded-t-control border-b-2 border-transparent px-2 text-table whitespace-nowrap sm:px-3 font-semibold text-ink-muted transition-colors duration-150 hover:text-ink data-[state=active]:border-brand data-[state=active]:bg-surface-selected data-[state=active]:text-ink"
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className="pt-4">
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

/** Equal segments in a bordered track; the selected one is brand-filled. */
export function SegmentedControl({
  label,
  options,
  value,
  onValueChange,
}: {
  label: string;
  options: { value: string; label: string; icon?: ReactNode }[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex rounded-control border border-line-strong bg-surface p-0.5"
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            "relative flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[3px] px-2.5 text-table font-semibold whitespace-nowrap transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
            value === option.value
              ? "bg-brand text-on-brand"
              : "text-ink-muted hover:bg-surface-hover hover:text-ink",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onValueChange(option.value)}
            className="sr-only"
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  );
}
