import type { ReactElement, ReactNode, SVGProps } from "react";
import type { StatusKind } from "@/lib/status-kinds";

/**
 * One shape per status kind, drawn on a 16px grid in `currentColor`, so each
 * reads in grayscale. Always shown next to a text label (see StatusBadge, 2.2),
 * so the glyph is hidden from assistive technology by default.
 */

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
};

const STROKE = 1.5;

function Frame({
  size = 16,
  children,
  ...rest
}: GlyphProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Dashed ring: an idea that has not been committed to yet. */
export function ProposedGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="proposed" {...props}>
      <circle
        cx="8"
        cy="8"
        r="6"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeDasharray="2.36 2.35"
      />
    </Frame>
  );
}

/** Open ring: committed to, not started. */
export function PlannedGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="planned" {...props}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth={STROKE} />
    </Frame>
  );
}

/** Half-filled ring: under way. */
export function ActiveGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="active" {...props}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth={STROKE} />
      <path d="M8 4.25a3.75 3.75 0 0 1 0 7.5z" fill="currentColor" />
    </Frame>
  );
}

/** Warning triangle: stuck and needs someone's attention. */
export function AttentionGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="attention" {...props}>
      <path
        d="M8 1.9 14.6 13.6H1.4Z"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinejoin="round"
      />
      <path
        d="M8 6.1v3.4"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
      <circle cx="8" cy="11.6" r="0.9" fill="currentColor" />
    </Frame>
  );
}

/** Ring with pause bars: deliberately on hold. */
export function PausedGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="paused" {...props}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth={STROKE} />
      <path
        d="M6.6 5.9v4.2M9.4 5.9v4.2"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
    </Frame>
  );
}

/** Filled circle with a check cut out, so it works on any background. */
export function DoneGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="done" {...props}>
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm3.53 5.03-1.06-1.06L7 8.44 5.53 6.97 4.47 8.03 7 10.56l4.53-4.53Z"
      />
    </Frame>
  );
}

/** Ring with a diagonal strike: stopped for good. */
export function DiscontinuedGlyph(props: GlyphProps) {
  return (
    <Frame data-glyph="discontinued" {...props}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth={STROKE} />
      <path
        d="M3.9 12.1 12.1 3.9"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
    </Frame>
  );
}

const GLYPHS: Record<StatusKind, (props: GlyphProps) => ReactElement> = {
  proposed: ProposedGlyph,
  planned: PlannedGlyph,
  active: ActiveGlyph,
  attention: AttentionGlyph,
  paused: PausedGlyph,
  done: DoneGlyph,
  discontinued: DiscontinuedGlyph,
};

/** The glyph for a status kind. Custom statuses pass their kind. */
export function StatusGlyph({
  kind,
  ...props
}: GlyphProps & { kind: StatusKind }) {
  const Glyph = GLYPHS[kind];
  return <Glyph {...props} />;
}
