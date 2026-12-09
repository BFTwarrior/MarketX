import type { ReactNode } from "react";

type SeriesIcon = "addIndicator" | "info" | "indicatorTypes" | "layers" | "scale" | "hide" | "watchlist" | "note";

// Keep the menu artwork on a 28px grid without changing toolbar or drawing icons.
const shapes: Record<SeriesIcon, ReactNode> = {
  addIndicator: <path d="m4 16 4.8-5.4a2.8 2.8 0 0 1 4.1 0l3 2.8a2.7 2.7 0 0 0 3.8 0l4.8-5.7M4.5 24v-4m3 4v-6m3 6v-8m3 8v-6m3 6v-4M23 16v7m-3.5-3.5h7" />,
  info: <>
    <circle cx="14" cy="14" r="10.5" />
    <path d="M12.5 13.5H14v6" />
    <circle cx="14" cy="10" r=".9" fill="currentColor" stroke="none" />
  </>,
  indicatorTypes: <>
    <rect x="5.5" y="5.5" width="7" height="7" rx="1.5" />
    <rect x="15.5" y="5.5" width="7" height="7" rx="1.5" />
    <rect x="5.5" y="15.5" width="7" height="7" rx="1.5" />
    <rect x="15.5" y="15.5" width="7" height="7" rx="1.5" />
  </>,
  layers: <path d="M3.5 13 14 6.5 24.5 13 14 19.5 3.5 13Zm0 6L14 25.5 24.5 19" />,
  scale: <>
    <path d="M7.5 20V5.5m-3.5 3.5 3.5-3.5L11 9m-.5 14h12m-3.5-3.5 3.5 3.5-3.5 3.5" />
    <circle cx="7.5" cy="23" r="2.5" />
  </>,
  hide: <path d="m4.5 23.5 19-19M6.7 19C5.4 18 4.2 16.6 3.3 15c2.6-4.5 6.5-7.5 10.7-7.5.9 0 1.8.1 2.7.4M10 22a11 11 0 0 0 4 .5c4.2 0 8.1-3 10.7-7.5a19.7 19.7 0 0 0-3.4-4.1M10 15a4 4 0 0 1 4-4m4 4a4 4 0 0 1-4 4" />,
  watchlist: <path d="M16.5 21.5 6 25V4h17v10M9.5 9.5h10m-10 5h10M23 16.5v9m-4.5-4.5h9" />,
  note: <path d="M13.5 4.5h-7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2v-5m-13 1v-4l9.3-9.3a1.5 1.5 0 0 1 2.1 0l2.4 2.4a1.5 1.5 0 0 1 0 2.1L15 18h-4.5Zm7.7-11.7 4 4m-11.2 3.1 4 4" />,
};

export function ChartContextSeriesIcon({ name }: { name: SeriesIcon }) {
  return <svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor">
    {shapes[name]}
  </svg>;
}
