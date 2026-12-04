"use client";

import type { IndicatorDashboard } from "@/types";
import {
  labelBackground,
  labelBackgroundIsTransparent,
  type ProjectedIndicatorLabel,
} from "./priceChartModel";

/**
 * Script-drawn overlays sitting on top of the chart canvas: text labels
 * projected to pane pixels, plus the little dashboard tables a Pine script can
 * request.
 *
 * Pure presentation — it owns no chart state, so it can be reasoned about (and
 * restyled) without touching the chart runtime.
 */
export function IndicatorOverlay({
  labels,
  dashboards,
}: {
  labels: ProjectedIndicatorLabel[];
  dashboards: IndicatorDashboard[];
}) {
  return (
    <>
      {labels.map((label) => (
        <div
          key={label.key}
          className={`${label.tooltip ? "pointer-events-auto" : "pointer-events-none"} absolute z-20 whitespace-pre-wrap font-mono text-[12px] font-semibold leading-none`}
          title={label.tooltip || undefined}
          aria-label={label.tooltip || undefined}
          style={{
            color: label.color,
            backgroundColor: labelBackground(label.backgroundColor),
            border: labelBackgroundIsTransparent(label.backgroundColor)
              ? "none"
              : "1px solid rgba(255, 255, 255, 0.12)",
            borderRadius: 2,
            left: label.x,
            padding: "2px 4px",
            top: label.y,
            transform: "translateY(-50%)",
            textShadow: "0 1px 2px rgba(0, 0, 0, 0.9)",
            // Keep the metadata available for future style-specific layout
            // while preserving the current compact overlay presentation.
            // `label_up` sits below its anchor with an upward pointer;
            // `label_down` sits above its anchor with a downward pointer.
            ...(label.style === "label.style_label_up" ? { transform: "translateY(0%)" } : {}),
            ...(label.style === "label.style_label_down" ? { transform: "translateY(-100%)" } : {}),
          }}
        >
          {label.text}
        </div>
      ))}
      {dashboards.map((dashboard, index) => (
        <div
          key={dashboard.key}
          className="pointer-events-none absolute z-20 w-[150px] overflow-hidden rounded-lg border border-terminal-border-strong bg-terminal-raised/85 font-mono leading-[15px] text-ink shadow-floating backdrop-blur-sm"
          style={{
            ...(dashboard.position === "Bottom Left"
              ? { bottom: 12 + index * 136, left: 12 }
              : dashboard.position === "Bottom Right"
                ? { bottom: 12 + index * 136, right: 64 }
                : { right: 64, top: 12 + index * 136 }),
            fontSize:
              dashboard.textSize === "Tiny"
                ? 9
                : dashboard.textSize === "Normal"
                  ? 12
                  : 10,
          }}
        >
          <div className="grid grid-cols-[1fr_auto] border-b border-gray-500/60">
            <div className="truncate px-1 text-cyan-300">{dashboard.title}</div>
            <div className="px-1 text-right text-gray-400">{dashboard.subtitle}</div>
          </div>
          {dashboard.rows.map((row, rowIndex) => (
            <div
              key={`${dashboard.key}:${row.label}:${rowIndex}`}
              className="grid grid-cols-[1fr_auto] border-b border-gray-500/40 last:border-b-0"
            >
              <div className="truncate px-1 text-gray-300">{row.label}</div>
              <div
                className="truncate px-1 text-right font-semibold"
                style={{ color: row.valueColor ?? "#ffffff" }}
              >
                {row.value}
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
