"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setDirectoryArchived } from "@/server/actions/directory";

/** Archives or restores a record. Nothing in the directory is deleted. */
export function ArchiveButton({
  kind,
  id,
  archived,
}: {
  kind: "contact" | "department";
  id: string;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setDirectoryArchived(kind, id, !archived);
            if (!result.ok) return setError(result.error.message);
            router.refresh();
          })
        }
      >
        {archived ? "Restore" : "Archive"}
      </Button>
      {error && (
        <span role="alert" className="text-table text-ink-danger">
          {error}
        </span>
      )}
    </>
  );
}
