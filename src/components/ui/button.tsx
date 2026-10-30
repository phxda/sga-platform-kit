import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Kbd } from "./kbd";
import { Tooltip } from "./tooltip";

export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "quiet" | "danger";
export type ButtonSize = "sm" | "md";

/**
 * Class list for a button. Never append a conflicting utility (`px-0`,
 * `hidden`) afterwards: Tailwind resolves conflicts by stylesheet order, not
 * class order. Use `icon` for square icon buttons and a wrapper to hide one.
 */
export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  icon = false,
) {
  return cx(
    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control text-table font-semibold whitespace-nowrap",
    "transition-colors duration-150 ease-standard disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" ? "h-8" : "h-9",
    icon
      ? size === "sm"
        ? "w-8"
        : "w-9"
      : size === "sm"
        ? "px-2.5"
        : "px-3.5",
    variant === "primary" && "bg-brand text-on-brand hover:bg-brand-hover",
    variant === "secondary" &&
      "border border-line-strong bg-surface text-ink hover:bg-surface-hover",
    variant === "ghost" && "text-ink-link hover:bg-surface-hover",
    variant === "quiet" &&
      "text-ink-muted hover:bg-surface-hover hover:text-ink",
    variant === "danger" && "bg-danger text-on-danger hover:opacity-90",
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shortcut hint shown inside the button (from 768px). */
  kbd?: string;
  leadingIcon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "secondary",
      size = "md",
      kbd,
      leadingIcon,
      className,
      type = "button",
      children,
      ...rest
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={cx(buttonClass(variant, size), className)}
        {...rest}
      >
        {leadingIcon}
        {children}
        {kbd && (
          <Kbd tone={variant === "primary" ? "brand" : "default"}>{kbd}</Kbd>
        )}
      </button>
    );
  },
);

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label"
> & {
  /** Required: an icon alone has no name. Also the tooltip text. */
  "aria-label": string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shortcut shown in the tooltip. */
  shortcut?: string;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      variant = "quiet",
      size = "md",
      shortcut,
      type = "button",
      children,
      className,
      ...rest
    },
    ref,
  ) {
    return (
      <Tooltip label={rest["aria-label"]} shortcut={shortcut}>
        <button
          ref={ref}
          type={type}
          className={cx(buttonClass(variant, size, true), className)}
          {...rest}
        >
          {children}
        </button>
      </Tooltip>
    );
  },
);
