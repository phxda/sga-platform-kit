"use client";

import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { useEffect, useRef, useState } from "react";
import { useUrlState } from "@/components/filters/use-url-state";
import { inputClass } from "@/components/ui/field-styles";

/** Text search in the URL (`q`): it reaches the list once typing pauses. */
export function SearchBox({
  query,
  value,
  label,
  placeholder,
}: {
  query: string;
  value: string;
  label: string;
  placeholder: string;
}) {
  const { apply } = useUrlState(query);
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setText(value);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: string) {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      apply((p) => {
        if (next.trim()) p.set("q", next.trim());
        else p.delete("q");
        p.delete("page");
      });
    }, 350);
  }

  return (
    <div className="relative w-full sm:w-72">
      <MagnifyingGlassIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(e) => change(e.target.value)}
        className={`${inputClass} h-9 pl-9`}
      />
    </div>
  );
}
