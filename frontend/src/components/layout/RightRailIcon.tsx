import { Cable, Settings, type LucideIcon } from "lucide-react";

export type RightRailIconName =
  | "watchlist"
  | "alerts"
  | "objects"
  | "pine"
  | "api"
  | "settings";

const LUCIDE_ICONS: Partial<Record<RightRailIconName, LucideIcon>> = {
  api: Cable,
  settings: Settings,
};

/**
 * Right-rail glyphs aligned with TradingView's 44x44 widgetbar icons for
 * watchlist, alerts, object-tree/data-window, and Pine Editor; custom
 * extensions retain 24px thin-stroke Lucide contours.
 */
export function RightRailIcon({ name }: { name: RightRailIconName }) {
  if (name === "watchlist") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        aria-hidden="true"
        className="relative z-10 shrink-0"
      >
        <path
          fill="currentColor"
          d="M31 11a1 1 0 0 1 1 1v22l-10-4-10 4V12a1 1 0 0 1 1-1zM13 32.523l9-3.6 9 3.6V12H13zM28 23H16v-1h12zm0-6H16v-1h12z"
        />
      </svg>
    );
  }

  if (name === "alerts") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        aria-hidden="true"
        className="relative z-10 shrink-0"
      >
        <path
          fill="currentColor"
          d="M35 14.66 29.16 9l-.7.72 5.84 5.66.7-.72ZM9 14.66 14.84 9l.7.72-5.84 5.66-.7-.72ZM22 16v7h-5v1h6v-8h-1Z"
        />
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M22 33a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm0-1a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"
        />
      </svg>
    );
  }

  if (name === "objects") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        aria-hidden="true"
        className="relative z-10 shrink-0"
      >
        <path
          fill="currentColor"
          d="M21.34 12.13a1 1 0 0 1 .98 0l10.41 5.93a1 1 0 0 1 0 1.73l-10.4 5.93a1 1 0 0 1-.99 0L10.78 19.8a1 1 0 0 1 0-1.75l10.56-5.92Zm.49.87-10.56 5.93 10.56 5.93 10.4-5.93L21.84 13ZM33.5 24.86l-11.66 6.8L10 25l.5-.87 11.33 6.38L32.99 24l.5.87Z"
        />
      </svg>
    );
  }

  if (name === "pine") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        aria-hidden="true"
        className="relative z-10 shrink-0"
      >
        <path
          fill="currentColor"
          d="M22.38 10.18a.5.5 0 0 0-.78.02l-9.5 12.5a.5.5 0 0 0 .57.77l6.85-2.4 5.72 4.81c.17.14.4.16.59.04l5.93-3.75a.5.5 0 0 0 .12-.74zm-8.47 11.8L22 11.3l8.73 10.33-5.14 3.25-5.65-4.76a.5.5 0 0 0-.5-.1z"
        />
        <path
          fill="currentColor"
          d="M13.64 26 9.1 32.2a.5.5 0 0 0 .4.8h25a.5.5 0 0 0 .4-.8L30.36 26l-.8.59 3.95 5.4H10.5l3.96-5.4z"
        />
      </svg>
    );
  }

  const Icon = LUCIDE_ICONS[name]!;
  return (
    <Icon
      aria-hidden="true"
      className="relative z-10 shrink-0"
      size={22}
      strokeWidth={1}
    />
  );
}
