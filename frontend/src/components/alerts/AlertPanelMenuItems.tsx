import type { ReactNode } from "react";
import { cn } from "@/utils/cn";
import type { AlertPanelCopyKey } from "./alertPanelCopy";

export type AlertKindFilter = "all" | "price";
export type PanelCopy = (key: AlertPanelCopyKey, variables?: Record<string, string | number>) => string;

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wide text-ink-faint">
      {children}
    </div>
  );
}

export function MenuButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

export function MenuToggle({
  label,
  checked,
  onClick,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]",
          checked
            ? "border-[#2962ff] bg-[#2962ff] text-white"
            : "border-terminal-border-strong text-transparent",
        )}
      >
        ✓
      </span>
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

export function MenuChoice({
  label,
  selected,
  onClick,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[32px] w-full items-center gap-2 px-3 text-left text-[14px] text-ink hover:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint disabled:hover:bg-transparent"
    >
      <span
        aria-hidden
        className={cn("h-2 w-2 shrink-0 rounded-full", selected ? "bg-[#2962ff]" : "bg-transparent")}
      />
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

export function NotificationDetails({ children, copy }: { children: ReactNode; copy: PanelCopy }) {
  return (
    <details className="border-t border-terminal-border">
      <summary className="flex h-[32px] cursor-pointer list-none items-center px-3 text-[14px] text-ink hover:bg-terminal-hover">
        {copy("notificationSettings")}
      </summary>
      <div className="px-1 pb-2">{children}</div>
    </details>
  );
}

export function MoreMenuTrigger({ copy, isOpen }: { copy: PanelCopy; isOpen: boolean }) {
  return (
    <button
      type="button"
      aria-label={copy("more")}
      aria-expanded={isOpen}
      title={copy("more")}
      className="flex h-[38px] w-[38px] items-center justify-center rounded-md text-ink hover:bg-terminal-hover"
    >
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0zm9.5-1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM19 14.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0z"
        />
      </svg>
    </button>
  );
}
