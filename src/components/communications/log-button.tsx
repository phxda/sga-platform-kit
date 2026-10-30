"use client";

import { PlusIcon } from "@radix-ui/react-icons";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LogCommunicationSheet } from "./log-sheet";

/**
 * "Log communication": opens the quick log in a side sheet over the page it sits on, which
 * pre-links the record the page shows (an initiative, contact or department).
 */
export function LogCommunicationButton({
  variant = "primary",
  size = "md",
  label = "Log communication",
}: {
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
  label?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        leadingIcon={<PlusIcon aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <LogCommunicationSheet
        open={open}
        onOpenChange={setOpen}
        pathname={pathname}
      />
    </>
  );
}
