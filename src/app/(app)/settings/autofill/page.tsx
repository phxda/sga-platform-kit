import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { AutofillForm } from "@/components/settings/autofill-form";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import {
  effectiveAutofillLimit,
  getAiUsageSplit,
  getAutofillUsage,
  getSettings,
} from "@/server/queries/settings";

export const metadata: Metadata = { title: "Autofill · SGA Platform" };

async function Content() {
  await connection();
  const [settings, usage, split] = await Promise.all([
    getSettings(),
    getAutofillUsage(),
    getAiUsageSplit(),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-title font-semibold">Autofill</h1>
      <p className="max-w-[68ch] text-table text-ink-muted">
        Reads a screenshot or PDF and suggests the fields of a communication or
        initiative, and (as meeting minutes) the action items in a
        committee&apos;s minutes. Each upload is one call to the AI service; at
        SGA&apos;s expected volume that costs well under a dollar a month. Both
        share one monthly limit.
      </p>
      <AutofillForm
        enabled={settings.autofill_enabled}
        monthlyLimit={settings.autofill_monthly_limit}
        effectiveLimit={effectiveAutofillLimit(settings.autofill_monthly_limit)}
        calls={usage.calls}
        minutesCalls={split.minutes}
        minutesEnabled={settings.minutes_enabled}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Content />
    </Suspense>
  );
}

// Behind a request-time access check (the layout), so there is nothing to validate as instant.
export const instant = false;
