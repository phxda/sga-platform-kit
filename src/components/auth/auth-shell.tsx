import type { ReactNode } from "react";
import { Logo } from "@/components/ui/logo";

/** Centered panel used by sign-in, invitation and first-sign-in pages. */
export function AuthShell({
  title,
  logoSrc,
  children,
}: {
  title: string;
  logoSrc?: string | null;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-panel border border-line bg-surface p-6 sm:p-8">
        <Logo src={logoSrc} size={48} />
        <h1 className="mt-5 font-display text-title font-extrabold">{title}</h1>
        <div className="mt-4 flex flex-col gap-4">{children}</div>
      </div>
    </main>
  );
}

/** A text input or native select, sized by its content (Settings rows put several in a line). */
export const controlClass =
  "rounded-control border border-line-strong bg-surface px-3 py-2 text-body text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60";

/** The same control, full width (forms). */
export const fieldClass = `w-full ${controlClass}`;

export const buttonClass =
  "inline-flex items-center justify-center rounded-control bg-brand px-4 py-2 text-body font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60";

export const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-control border border-line-strong bg-surface px-3 py-1.5 text-table font-semibold text-ink hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60";

/** Suspense fallback for pages that read the session: an empty page while it loads. */
export function PageLoading() {
  return <main className="min-h-screen" aria-busy="true" />;
}
