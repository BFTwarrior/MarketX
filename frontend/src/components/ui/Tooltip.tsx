"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { computeTooltipPosition, type TooltipPlacement } from "./tooltipPosition";

export type { TooltipPlacement };

export interface TooltipOptions {
  text?: string;
  shortcut?: string;
  placement?: TooltipPlacement;
  disabled?: boolean;
  suppressed?: boolean;
}

/**
 * Shared hover/focus-visible tooltip controller for toolbar and rail controls.
 * Suppresses the native `title` attribute while visible so the browser never
 * paints a second OS tooltip over the custom dark surface.
 */
export function useHoverTooltip({
  text,
  shortcut,
  placement = "bottom",
  disabled = false,
  suppressed = false,
}: TooltipOptions) {
  const [state, setState] = useState<{ open: boolean; anchor: DOMRect | null }>({
    open: false,
    anchor: null,
  });

  const active = Boolean(state.open && state.anchor && text && !disabled && !suppressed);

  const hide = useCallback(() => {
    setState((current) => (current.open ? { open: false, anchor: null } : current));
  }, []);

  const showFromElement = useCallback(
    (element: HTMLElement) => {
      if (!text || disabled || suppressed) return;
      setState({ open: true, anchor: element.getBoundingClientRect() });
    },
    [disabled, suppressed, text],
  );

  const onMouseEnter = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      showFromElement(event.currentTarget);
    },
    [showFromElement],
  );

  const onFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.matches(":focus-visible")) return;
      showFromElement(event.currentTarget);
    },
    [showFromElement],
  );

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    const onScroll = () => hide();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [active, hide]);

  return {
    open: active,
    tooltipNode: active ? (
      <HoverTooltip
        anchor={state.anchor!}
        text={text!}
        shortcut={shortcut}
        placement={placement}
      />
    ) : null,
    triggerProps: {
      onMouseEnter,
      onMouseLeave: hide,
      onFocus,
      onBlur: hide,
      onPointerDown: hide,
    },
  };
}

function HoverTooltip({
  anchor,
  text,
  shortcut,
  placement,
}: {
  anchor: DOMRect;
  text: string;
  shortcut?: string;
  placement: TooltipPlacement;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>(() =>
    computeTooltipPosition(anchor, { width: 120, height: 24 }, placement, {
      width: typeof window === "undefined" ? 1280 : window.innerWidth,
      height: typeof window === "undefined" ? 720 : window.innerHeight,
    }),
  );

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPosition(
      computeTooltipPosition(
        anchor,
        { width: rect.width, height: rect.height },
        placement,
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [anchor, placement, shortcut, text]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={tooltipRef}
      data-chart-ui
      data-tv-tooltip
      role="tooltip"
      style={{ left: position.left, top: position.top }}
      className="pointer-events-none fixed z-[1100] inline-flex min-h-[24px] items-center gap-2 whitespace-nowrap rounded-[4px] bg-[#303030] px-2 py-1 text-[12px] font-normal leading-[16px] text-white shadow-[0_2px_6px_rgba(0,0,0,0.28)]"
    >
      <span>{text}</span>
      {shortcut && (
        <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-[#646464] px-1.5 font-sans text-xs leading-none text-white">
          {shortcut}
        </kbd>
      )}
    </div>,
    document.body,
  );
}
