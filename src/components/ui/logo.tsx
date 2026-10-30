/* eslint-disable @next/next/no-img-element -- the logo is an uploaded file of unknown size served from Storage */

/**
 * SGA logo. Until SGA uploads one (D8, Settings > Branding), this renders a
 * square placeholder that reads "SGA LOGO". Pass the uploaded image's URL as
 * `src` and it replaces the placeholder.
 */
export function Logo({
  src,
  size = 36,
  tone = "default",
  className = "",
}: {
  /** Public URL of the uploaded branding logo; null or omitted shows the placeholder. */
  src?: string | null;
  /** Square size in px. */
  size?: number;
  /** `sidebar` draws the placeholder for the Heritage Blue sidebar. */
  tone?: "default" | "sidebar";
  className?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt="SGA"
        width={size}
        height={size}
        className={`shrink-0 object-contain ${className}`}
      />
    );
  }

  const colors =
    tone === "sidebar"
      ? "border-on-sidebar-muted text-on-sidebar"
      : "border-ink text-ink";

  return (
    <span
      role="img"
      aria-label="SGA logo"
      data-placeholder-logo=""
      style={{ width: size, height: size, fontSize: Math.max(size * 0.26, 8) }}
      className={`inline-flex shrink-0 flex-col items-center justify-center border-[1.5px] font-display leading-[0.95] font-extrabold ${colors} ${className}`}
    >
      <span aria-hidden="true">SGA</span>
      <span aria-hidden="true">LOGO</span>
    </span>
  );
}
