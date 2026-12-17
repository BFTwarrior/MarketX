"use client";

import { MenuItem } from "@/components/ui/Dropdown";

export function Rule() {
  return <div role="separator" className="mx-1.5 my-1.5 border-t border-terminal-border" />;
}

export function LayoutItem({
  onClick,
  children,
  disabled,
  icon,
}: {
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <MenuItem
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`mx-1.5 min-h-8 w-[calc(100%_-_12px)] rounded-md py-0 text-sm leading-[18px] font-normal text-ink ${icon ? "gap-1 px-1" : "gap-2 px-2"}`}
    >
      {icon && (
        <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </MenuItem>
  );
}

export function LayoutSwitch({
  label,
  enabled,
  disabled,
  onClick,
}: {
  label: string;
  enabled: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={enabled}
      disabled={disabled}
      onClick={onClick}
      className="saved-layout-switch"
    >
      {label}
      <span
        aria-hidden="true"
        className={`flex h-5 w-[38px] items-center rounded-full px-[3px] ${enabled ? "justify-end bg-[#222]" : "bg-[#9c9c9c]"}`}
      >
        <span className="size-3.5 rounded-full bg-terminal-panel" />
      </span>
    </button>
  );
}

// Icon geometry measured from the visible TradingView layout menu.
export function SavedLayoutIcon({
  kind,
  filled = false,
}: {
  kind: "copy" | "rename" | "download" | "new" | "open" | "star";
  filled?: boolean;
}) {
  const icons = {
    copy: (
      <svg aria-hidden="true" width="28" height="28" fill="none">
        <path
          stroke="currentColor"
          d="M8 9.5H6.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V20m-8-1.5h11a1 1 0 0 0 1-1v-11a1 1 0 0 0-1-1h-11a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1z"
        ></path>
      </svg>
    ),
    rename: (
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28">
        <path
          fill="currentColor"
          d="M16.73 6.56a2.5 2.5 0 0 1 3.54 0l1.17 1.17a2.5 2.5 0 0 1 0 3.54l-.59.58-9 9-1 1-.14.15H6v-4.7l.15-.15 1-1 9-9 .58-.59Zm2.83.7a1.5 1.5 0 0 0-2.12 0l-.23.24 3.29 3.3.23-.24a1.5 1.5 0 0 0 0-2.12l-1.17-1.17Zm.23 4.24L16.5 8.2l-8.3 8.3 3.3 3.3 8.3-8.3Zm-9 9L7.5 17.2l-.5.5V21h3.3l.5-.5Z"
        ></path>
      </svg>
    ),
    download: (
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none">
        <path
          fill="currentColor"
          d="M7 17v4.5a.5.5 0 0 0 .5.5h14a.5.5 0 0 0 .5-.5V17h1v4.5a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 6 21.5V17zm8-11v11.293l3.146-3.146.707.707-4.353 4.353-4.353-4.353.707-.707L14 17.293V6z"
        ></path>
      </svg>
    ),
    new: (
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none">
        <path
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M13.9 14.1V22h1.2v-7.9H23v-1.2h-7.9V5h-1.2v7.9H6v1.2h7.9z"
        ></path>
      </svg>
    ),
    open: (
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28">
        <path
          fill="currentColor"
          d="M5 7.5C5 6.67 5.67 6 6.5 6h4.2l2 2h8.8c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-15A1.5 1.5 0 0 1 5 19.5v-12ZM6.5 7a.5.5 0 0 0-.5.5V11h16V9.5a.5.5 0 0 0-.5-.5h-9.2l-2-2H6.5ZM22 12H6v7.5c0 .28.22.5.5.5h15a.5.5 0 0 0 .5-.5V12Z"
        ></path>
      </svg>
    ),
    star: (
      <svg
        aria-hidden="true"
        viewBox="0 0 18 18"
        width="18"
        height="18"
        fill={filled ? "currentColor" : "none"}
      >
        <path
          stroke="currentColor"
          d="M9 2.13l1.903 3.855.116.236.26.038 4.255.618-3.079 3.001-.188.184.044.259.727 4.237-3.805-2L9 12.434l-.233.122-3.805 2.001.727-4.237.044-.26-.188-.183-3.079-3.001 4.255-.618.26-.038.116-.236L9 2.13z"
        ></path>
      </svg>
    ),
  };
  return (
    <span style={{ display: "contents", ...(filled ? { fill: "currentColor" } : {}) }}>{icons[kind]}</span>
  );
}
