import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

/** Shown in place of a page the member's tier can't open. */
export function AccessDenied() {
  return (
    <div className="flex max-w-[68ch] flex-col items-start gap-3 py-8">
      <h1 className="font-display text-title font-extrabold">
        You don&apos;t have access to this page
      </h1>
      <p className="text-body text-ink-muted">
        Your role doesn&apos;t include this area. If you think it should, ask an
        SGA administrator.
      </p>
      <Link href="/" className={buttonClass("secondary")}>
        Go to Home
      </Link>
    </div>
  );
}
