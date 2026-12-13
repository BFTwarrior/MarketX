"use client";

import type { ReactNode, ButtonHTMLAttributes } from "react";
import { useHoverTooltip } from "@/components/ui/Tooltip";

export function TreeButton({
  label,
  children,
  onClick,
  compact = false,
  ...props
}: {
  label: string;
  children: ReactNode;
  compact?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { open, tooltipNode, triggerProps } = useHoverTooltip({
    text: label,
    placement: "bottom",
    disabled: Boolean(props.disabled),
  });

  return (
    <>
      <button
        type="button"
        title={open ? undefined : label}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          onClick?.(event);
        }}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        className={`flex items-center justify-center text-ink-muted enabled:hover:bg-terminal-hover enabled:hover:text-ink disabled:cursor-default disabled:text-ink-faint ${compact ? "h-6 w-6" : "h-[38px] w-[38px]"}`}
        {...props}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}

export function MenuAction({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="h-8 w-full rounded-sm px-2 text-left text-sm text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      {label}
    </button>
  );
}
