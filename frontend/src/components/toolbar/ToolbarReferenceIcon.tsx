import type { ReactNode } from "react";
import { ReferenceChartIcon } from "@/components/chart/ReferenceChartIcon";

export type ToolbarReferenceIconName =
  | "brand"
  | "indicators"
  | "alerts"
  | "settings"
  | "layout"
  | "panels"
  | "fullscreen"
  | "snapshot";

/** Thin toolbar contours sized to the measured 28px reference viewport. */
export function ToolbarReferenceIcon({
  name,
  size = 28,
}: {
  name: ToolbarReferenceIconName;
  size?: number;
}) {
  let shape: ReactNode;
  const viewBox = "0 0 28 28";
  switch (name) {
    case "brand":
      shape = <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"><path d="M4 20V12h4v8M12 20V7h4v13M20 20V4h4v16M2 10l7-4 4 2 9-5" /></g>;
      break;
    case "indicators":
      shape = <><path d="M6 12l4.8-4.8a1 1 0 0 1 1.4 0l2.7 2.7a1 1 0 0 0 1.3.1L23 5" fill="none" stroke="currentColor" /><path fill="currentColor" fillRule="evenodd" d="M19 12a1 1 0 0 0-1 1v4h-3v-1a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1v2H7a1 1 0 0 0-1 1v4h17V13a1 1 0 0 0-1-1h-3zm0 10h3v-9h-3v9zm-1 0v-4h-3v4h3zm-4-4.5V22h-3v-6h3v1.5zM10 22v-3H7v3h3z" /></>;
      break;
    case "alerts":
      shape = (
        <>
          <g stroke="currentColor">
            <path d="M3.5 8.65 8.25 3.4m11.5 0 4.75 5.25" />
            <path d="M22.5 14A8.5 8.5 0 1 0 14 22.5M14.5 9v5.5H11" />
          </g>
          <path
            d="M19.5 15q1.1 3.4 4.5 4.5-3.4 1.1-4.5 4.5-1.1-3.4-4.5-4.5 3.4-1.1 4.5-4.5Zm0 2.35q-.75 1.4-2.15 2.15 1.4.75 2.15 2.15.75-1.4 2.15-2.15-1.4-.75-2.15-2.15Z"
            fill="currentColor"
            fillRule="evenodd"
          />
        </>
      );
      break;
    case "settings":
      return <ReferenceChartIcon name="settings" size={size} />;
    case "layout":
      shape = <rect x="4.5" y="5.5" width="19" height="17" rx="2" fill="none" stroke="currentColor" />;
      break;
    case "panels":
      shape = (
        <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
          <rect x="4.5" y="5.5" width="19" height="17" rx="2" />
          <path d="M4.5 18.5h19" />
        </g>
      );
      break;
    case "fullscreen":
      shape = <path fill="currentColor" d="M7 18.5A2.5 2.5 0 0 0 9.5 21H12v1H9.5A3.5 3.5 0 0 1 6 18.5V16h1zm15 0a3.5 3.5 0 0 1-3.5 3.5H16v-1h2.5a2.5 2.5 0 0 0 2.5-2.5V16h1zM12 7H9.5A2.5 2.5 0 0 0 7 9.5V12H6V9.5A3.5 3.5 0 0 1 9.5 6H12zm6.5-1A3.5 3.5 0 0 1 22 9.5V12h-1V9.5A2.5 2.5 0 0 0 18.5 7H16V6z" />;
      break;
    case "snapshot":
      shape = <g fill="currentColor" fillRule="evenodd"><path d="M11.118 6a.5.5 0 0 0-.447.276L9.809 8H5.5A1.5 1.5 0 0 0 4 9.5v10A1.5 1.5 0 0 0 5.5 21h16a1.5 1.5 0 0 0 1.5-1.5v-10A1.5 1.5 0 0 0 21.5 8h-4.309l-.862-1.724A.5.5 0 0 0 15.882 6h-4.764zm-1.342-.17A1.5 1.5 0 0 1 11.118 5h4.764a1.5 1.5 0 0 1 1.342.83L17.809 7H21.5A2.5 2.5 0 0 1 24 9.5v10a2.5 2.5 0 0 1-2.5 2.5h-16A2.5 2.5 0 0 1 3 19.5v-10A2.5 2.5 0 0 1 5.5 7h3.691l.585-1.17z" /><path d="M13.5 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0 1a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z" /></g>;
      break;
  }

  return <svg width={size} height={size} viewBox={viewBox} fill="none" aria-hidden="true">{shape}</svg>;
}
