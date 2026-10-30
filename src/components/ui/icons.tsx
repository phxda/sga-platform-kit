import type { SVGProps } from "react";

/**
 * Icons not in Radix Icons, drawn to match them: 15px grid, 1px-ish strokes,
 * currentColor. Every other icon comes from @radix-ui/react-icons.
 */

/** People in a row: a committee. */
export function CommitteeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 15 15"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <circle cx="7.5" cy="4.5" r="2" stroke="currentColor" />
      <path
        d="M3.5 12.5c0-2.2 1.8-4 4-4s4 1.8 4 4"
        stroke="currentColor"
        strokeLinecap="round"
      />
      <circle cx="2.75" cy="6" r="1.25" stroke="currentColor" />
      <circle cx="12.25" cy="6" r="1.25" stroke="currentColor" />
      <path
        d="M.5 11.5c0-1.4.9-2.5 2.25-2.5M14.5 11.5c0-1.4-.9-2.5-2.25-2.5"
        stroke="currentColor"
        strokeLinecap="round"
      />
    </svg>
  );
}
