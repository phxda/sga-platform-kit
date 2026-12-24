"use client";

import { Button } from "@/components/ui/button";

/** Shown inside the shell when a page can't load its data. Nothing the person saved is lost. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex max-w-[68ch] flex-col items-start gap-3 py-8"
    >
      <h1 className="font-display text-title font-semibold">
        This page couldn&apos;t load
      </h1>
      <p className="text-body text-ink-muted">
        Something went wrong while getting the data. Try again in a moment. If
        it keeps happening, tell an SGA administrator.
      </p>
      <Button variant="secondary" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
