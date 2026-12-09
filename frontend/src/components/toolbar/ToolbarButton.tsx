"use client";

import { forwardRef } from "react";
import { cn } from "@/utils/cn";
import { useHoverTooltip, type TooltipPlacement } from "@/components/ui/Tooltip";

/**
 * Top-toolbar control shared by every button in the strip.
 *
 * TradingView paints the interaction states on a `::before` layer, NOT on the
 * button itself (evidence/b2-tv-rules.json):
 *
 *   .button::before { inset: 2px; border-radius: 6px; }
 *   .button:hover::before { background: rgb(242,242,242); }    -> #f2f2f2
 *   .button.isActive::before { background: rgb(235,235,235); } -> #ebebeb
 *
 * The button box itself keeps `border-radius: 0` and stays transparent, so the
 * hover fill is a 34×34 rounded square floating inside a 38px row instead of a
 * rounded button filling it. Painting the state on the button (`hover:bg-*` +
 * `rounded-md`) is visibly rounder and larger than the reference; every 38px
 * control routes through this shell so the geometry cannot drift per call site.
 */
type ToolbarButtonSize = "icon" | "text" | "chip" | "plain";

const SIZE_CLASS: Record<ToolbarButtonSize, string> = {
  /** 38×38 icon-only button (style switch, undo, settings, fullscreen…). */
  icon: "h-[38px] w-[38px]",
  /** 75×38 icon + label button (indicators, alerts, replay). */
  text: "h-[38px] w-[75px]",
  /** Interval chip: height-only, width follows the label. */
  chip: "h-[38px] px-[6px]",
  /** Any other toolbar control that only needs the state layer. */
  plain: "h-[38px]",
};

export type ToolbarButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: ToolbarButtonSize;
  /**
   * Persistent selected state. TV shows it as the `#ebebeb` fill with BLACK
   * text — the toolbar never tints the label blue in the reference, because the
   * active interval is a filled cell rather than a link.
   */
  active?: boolean;
  /** False renders the idle chrome without any hover response (e.g. brand). */
  interactive?: boolean;
  /** Custom dark TradingView hover tooltip text; falls back to `title` when omitted. */
  tooltip?: string;
  shortcut?: string;
  tooltipPlacement?: TooltipPlacement;
  tooltipSuppressed?: boolean;
  /**
   * Dim the whole control to 50% while disabled. TradingView's undo/redo pair
   * fades to `opacity: 0.5` when there is no history; most other toolbar
   * controls keep full opacity and only lose their hover response.
   */
  dimWhenDisabled?: boolean;
};

export const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  function ToolbarButton(
    {
      size = "icon",
      active = false,
      interactive = true,
      tooltip,
      shortcut,
      tooltipPlacement = "bottom",
      tooltipSuppressed,
      dimWhenDisabled = false,
      className,
      children,
      title,
      onMouseEnter,
      onMouseLeave,
      onFocus,
      onBlur,
      onPointerDown,
      ...rest
    },
    ref,
  ) {
    const resolvedTooltip = tooltip ?? title;
    const canInteract = interactive && !rest.disabled;
    const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
      text: resolvedTooltip,
      shortcut,
      placement: tooltipPlacement,
      disabled: rest.disabled,
      suppressed: tooltipSuppressed ?? rest["aria-expanded"] === true,
    });

    return (
      <>
        <button
          ref={ref}
          type="button"
          data-toolbar-button={size}
          data-active={active || undefined}
          title={rest.disabled || tooltipOpen ? undefined : title}
          className={cn(
            // Body: transparent, square, flex-centred. `relative` anchors ::before.
            "group relative isolate flex shrink-0 items-center justify-center rounded-none text-toolbar-ink",
            "transition-none outline-hidden focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-brand",
            // State layer: 34×34 @ inset 2, radius 6 — the reference geometry.
            "before:pointer-events-none before:absolute before:inset-[2px] before:-z-10 before:rounded-[6px] before:content-[''] before:transition-colors",
            canInteract && "hover:before:bg-toolbar-hover active:before:bg-toolbar-hover",
            active && "before:bg-toolbar-active",
            active && canInteract && "hover:before:bg-toolbar-active-hover",
            dimWhenDisabled && "disabled:opacity-50",
            SIZE_CLASS[size],
            className,
          )}
          {...rest}
          onMouseEnter={(event) => {
            triggerProps.onMouseEnter(event);
            onMouseEnter?.(event);
          }}
          onMouseLeave={(event) => {
            triggerProps.onMouseLeave();
            onMouseLeave?.(event);
          }}
          onFocus={(event) => {
            triggerProps.onFocus(event);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            triggerProps.onBlur();
            onBlur?.(event);
          }}
          onPointerDown={(event) => {
            triggerProps.onPointerDown();
            onPointerDown?.(event);
          }}
        >
          {children}
        </button>
        {tooltipNode}
      </>
    );
  },
);

/**
 * Vertical group divider.
 *
 * TV renders a real `<hr>`: 1×22 centred at y=8 with `border-left: 1px solid`
 * and 4px inline margins, which is what produces the 9px gap between groups
 * (4 + 1 + 4). Measured in evidence/b2-tv-seps.json.
 */
export function ToolbarDivider() {
  return (
    <hr
      data-toolbar-divider
      className="mx-1 h-[22px] w-0 shrink-0 self-center border-0 border-l border-toolbar-divider"
    />
  );
}
