"use client";

import type { ReactNode, ButtonHTMLAttributes } from "react";
import { useAtomValue } from "jotai";
import { Eye, EyeOff } from "lucide-react";
import { ChartStyleGlyph } from "@/components/toolbar/ChartStyleGlyph";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { chartStatusPreviewAtom } from "../../chartStatus";
import { cn } from "@/utils/cn";
import { useHoverTooltip } from "@/components/ui/Tooltip";

export function TreeButton({
  label,
  children,
  onClick,
  compact = false,
  tooltip,
  className,
  ...props
}: {
  label: string;
  children: ReactNode;
  compact?: boolean;
  tooltip?: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { tooltipNode, triggerProps } = useHoverTooltip({
    text: tooltip ?? label,
    placement: "top",
    disabled: Boolean(props.disabled),
  });

  return (
    <>
      <button
        type="button"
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
        className={cn(
          "flex shrink-0 items-center justify-center rounded-md enabled:hover:text-ink disabled:cursor-default disabled:text-[#b2b2b2] dark:disabled:text-ink-faint",
          compact ? "h-6 w-6 text-ink-muted enabled:hover:bg-terminal-hover" : "h-[38px] w-[38px] text-ink enabled:hover:bg-terminal-hover",
          className,
        )}
        {...props}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}

export function SeriesGlyph() {
  const saved = useAtomValue(chartSettingsAtom);
  const settings = useAtomValue(chartStatusPreviewAtom) ?? saved;
  return <ChartStyleGlyph style={settings.symbol.style} />;
}

export function SeriesEye({ visible, label, tooltip, onToggle, disabled }: {
  disabled?: boolean;
  visible: boolean;
  label: string;
  tooltip: string;
  onToggle: () => void;
}) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <TreeButton
      compact
      label={label}
      tooltip={tooltip}
      disabled={disabled}
      aria-pressed={!visible}
      onClick={onToggle}
      className={cn(
        "h-[22px] w-[22px] rounded enabled:hover:bg-black/10 dark:enabled:hover:bg-white/15",
        visible && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
      )}
    >
      <Icon size={18} strokeWidth={1.35} />
    </TreeButton>
  );
}

export function MenuAction({
  label, icon, shortcut,
  onClick,
  disabled = false,
}: {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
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
      aria-label={label}
      className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm whitespace-nowrap text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span className="grid size-5 shrink-0 place-items-center [&>svg]:size-5 [&>svg]:stroke-[1.3]">{icon}</span>
      {label}
      {shortcut && <span className="ml-auto pl-2 text-xs text-ink-muted">{shortcut}</span>}
    </button>
  );
}
