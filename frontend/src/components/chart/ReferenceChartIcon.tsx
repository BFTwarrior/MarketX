import type { ReactNode } from "react";

export type ReferenceIconName = "reset" | "alert" | "buy" | "sell" | "order" | "settings" | "watchlist" | "objects" | "railAlerts";
/** Thin vector contours measured from the reference UI; no icon-font scaling. */
export function ReferenceChartIcon({name, size = 28}: {name: ReferenceIconName; size?: number}) {
  let shape: ReactNode;
  const rail = name === "watchlist" || name === "objects" || name === "railAlerts";
  switch (name) {
    case "reset": shape = <g fill="none" stroke="currentColor"><path d="M6.5 15A8.5 8.5 0 1 0 15 6.5H8.5"/><path d="M12 10 8.5 6.5 12 3"/></g>; break;
    case "alert": shape = <><path d="m19.54 4.5 3.96 4.32-.74.68-3.96-4.32.74-.68ZM7.46 4.5 3.5 8.82l.74.68L8.2 5.18l-.74-.68ZM19.74 10.33A7.5 7.5 0 0 1 21 14.5v.5h1v-.5a8.5 8.5 0 1 0-8.5 8.5h.5v-1h-.5a7.5 7.5 0 1 1 6.24-11.67Z"/><path d="M13 9v5h-3v1h4V9h-1ZM19 20v-4h1v4h4v1h-4v4h-1v-4h-4v-1h4Z"/></>; break;
    case "buy": case "sell": shape = <g transform={name === "sell" ? "translate(0 28) scale(1 -1)" : undefined}><path fillRule="evenodd" d="m14 9-6.5 5.9a1.7 1.7 0 0 0 2.2 2.6l4.3-3.6 4.3 3.6a1.7 1.7 0 0 0 2.2-2.6L14 9Zm0 1.4 5.8 5.2a.7.7 0 0 1-.9 1.1L14 12.6l-4.9 4.1a.7.7 0 0 1-.9-1.1l5.8-5.2Z"/></g>; break;
    case "order": shape = <path d="M22 6H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h10v1H6a2 2 0 0 1-2-2V7c0-1.1.9-2 2-2h16a2 2 0 0 1 2 2v8h-1V7a1 1 0 0 0-1-1m-6 6.77-3.41-2.48-.6.81 4 2.9 4-2.9-.58-.8zm-4 2.47L8.59 17.7l-.6-.8L12 14 16 16.9l-.59.81zM21 17v3h-3v1h3v3h1v-3h3v-1h-3v-3z"/>; break;
    case "settings": shape = <><path fillRule="evenodd" d="M18 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-1 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z"/><path fillRule="evenodd" d="M8.5 5h11l5 9-5 9h-11l-5-9 5-9Zm-3.86 9L9.1 6h9.82l4.45 8-4.45 8H9.1l-4.45-8Z"/></>; break;
    case "watchlist": shape = <path d="M31 11a1 1 0 0 1 1 1v22l-10-4-10 4V12a1 1 0 0 1 1-1zM13 32.523l9-3.6 9 3.6V12H13zM28 23H16v-1h12zm0-6H16v-1h12z"/>; break;
    case "objects": shape = <path d="M21.34 12.13a1 1 0 0 1 .98 0l10.41 5.93a1 1 0 0 1 0 1.73l-10.4 5.93a1 1 0 0 1-.99 0L10.78 19.8a1 1 0 0 1 0-1.75l10.56-5.92Zm.49.87-10.56 5.93 10.56 5.93 10.4-5.93L21.84 13ZM33.5 24.86l-11.66 6.8L10 25l.5-.87 11.33 6.38L32.99 24l.5.87Z"/>;
      break;
    case "railAlerts": shape = <><path d="M35 14.66 29.16 9l-.7.72 5.84 5.66.7-.72ZM9 14.66 14.84 9l.7.72-5.84 5.66-.7-.72ZM22 16v7h-5v1h6v-8h-1Z"/><path fillRule="evenodd" d="M22 33a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm0-1a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"/></>;
  }
  return <svg width={size} height={size} viewBox={rail ? "0 0 44 44" : "0 0 28 28"} fill="currentColor" aria-hidden="true">{shape}</svg>;
}
