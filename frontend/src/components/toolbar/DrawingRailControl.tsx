import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils/cn";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { DrawingToolIcon } from "@/components/chart/drawing/DrawingToolIcon";
import { OfficialDrawingToolGlyph } from "@/components/chart/drawing/OfficialDrawingToolGlyph";
import { getOfficialDrawingToolGlyph } from "@/components/chart/drawing/officialDrawingToolGlyphRegistry";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import type { DrawingTool } from "@/types";

/** Rail hit area and inset highlight are independent, like the reference UI. */
export function DrawingRailButton({
  label,
  active,
  tooltip,
  shortcut,
  tooltipSuppressed,
  children,
  className,
  title,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  onPointerDown,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  active?: boolean;
  tooltip?: string;
  shortcut?: string;
  tooltipSuppressed?: boolean;
}) {
  const resolvedTooltip = tooltip ?? title ?? label;
  const { open, tooltipNode, triggerProps } = useHoverTooltip({
    text: resolvedTooltip,
    shortcut,
    placement: "right",
    disabled: props.disabled,
    suppressed: tooltipSuppressed ?? props["aria-expanded"] === true,
  });

  return (
    <>
      <button
        type="button"
        title={open ? undefined : (title ?? label)}
        aria-label={label}
        data-rail-main
        aria-pressed={active ?? false}
        className={cn("group/main flex h-[38px] w-[52px] shrink-0 items-center justify-center border-0 bg-transparent p-0 text-ink focus-visible:outline-none disabled:opacity-40", className)}
        {...props}
        onMouseEnter={(event) => {
          triggerProps.onMouseEnter(event);
          onMouseEnter?.(event);
        }}
        onMouseLeave={(event) => {
          triggerProps.onMouseLeave();
          onMouseLeave?.(event);
        }}
        onFocus={(event) => {
          triggerProps.onFocus(event);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          triggerProps.onBlur();
          onBlur?.(event);
        }}
        onPointerDown={(event) => {
          triggerProps.onPointerDown();
          onPointerDown?.(event);
        }}
      >
        <span data-rail-highlight className={cn("flex h-[34px] w-[34px] items-center justify-center rounded-[4px] transition-colors group-hover/main:bg-terminal-hover group-focus-visible/main:bg-terminal-hover group-focus-visible/main:ring-1 group-focus-visible/main:ring-brand", active && "bg-terminal-hover")}>{children}</span>
      </button>
      {tooltipNode}
    </>
  );
}

export function DrawingRailArrow({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: label,
    placement: "right",
    suppressed: open,
  });

  return (
    <>
      <button
        type="button"
        data-rail-arrow
        data-rail-group-trigger
        aria-label={label}
        aria-expanded={open}
        title={tooltipOpen ? undefined : label}
        onClick={onClick}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        className={cn("absolute left-[41px] top-[2px] z-10 flex h-[34px] w-[11px] items-center justify-center rounded-l-[4px] border-0 bg-transparent p-0 text-ink opacity-0 transition-opacity hover:bg-terminal-hover focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand group-hover/rail:opacity-100 group-focus-within/rail:opacity-100", open && "opacity-100")}
      >
        <svg width="4" height="7" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true" className="drawing-rail-chevron"><path d="M.6 1.4l1.4-1.4 8 8-8 8-1.4-1.4 6.389-6.532-6.389-6.668z" /></svg>
      </button>
      {tooltipNode}
    </>
  );
}

export function DrawingRailSeparator() {
  return <div role="separator" className="mx-[8px] mb-[6px] mt-[6px] h-px w-[36px] shrink-0 bg-terminal-border" />;
}

/** 28px glyphs measured from the visible reference; other tools keep their own glyph. */
export function DrawingRailIcon({ tool, groupId }: { tool: DrawingTool | "magnet" | "keepDrawing" | "lock" | "hide" | "remove"; groupId?: string }) {
  const paths: Partial<Record<typeof tool, ReactNode>> = {
    crosshair: <path d="M18 15h8v-1h-8zM14 18v8h1v-8zM14 3v8h1v-8zM3 15h8v-1h-8z" />,
    fibRetracement: <><path d="M3 5h22v-1H3zM3 17h22v-1H3zM3 11h19.5v-1H3zM5.5 23H25v-1H5.5z" /><g fill="none" stroke="currentColor"><circle cx="3.5" cy="22.5" r="2" /><circle cx="24.5" cy="10.5" r="2" /></g></>,
    xabcdPattern: <><path d="M20.449 8.505l2.103 9.112.974-.225-2.103-9.112zM13.943 14.011l7.631 4.856.537-.844-7.631-4.856zM14.379 11.716l4.812-3.609-.6-.8-4.812 3.609zM10.96 13.828l-4.721 6.744.819.573 4.721-6.744zM6.331 20.67l2.31-13.088-.985-.174-2.31 13.088zM9.041 7.454l1.995 3.492.868-.496-1.995-3.492z" /><g fill="none" stroke="currentColor">{[[8.5,5.5],[5.5,22.5],[12.5,12.5],[20.5,6.5],[23.5,19.5]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="2" />)}</g></>,
    long: <path d="M5.5 20c1.2 0 2.22.86 2.45 2H25v1H7.95a2.5 2.5 0 1 1-2.45-3m0 1a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M25 18H5v-1h20zm-11-4h3v1h-4V9h1zM5.5 4c1.2 0 2.22.86 2.45 2H25v1H7.95A2.5 2.5 0 1 1 5.5 4m0 1a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3" />,
    brush: <path d="M1.789 23l.859-.854.221-.228c.18-.19.38-.409.597-.655.619-.704 1.238-1.478 1.815-2.298.982-1.396 1.738-2.776 2.177-4.081 1.234-3.667 5.957-4.716 8.923-1.263 3.251 3.785-.037 9.38-5.379 9.38H1.789zm9.211-1c4.544 0 7.272-4.642 4.621-7.728-2.45-2.853-6.225-2.015-7.216.931-.474 1.408-1.273 2.869-2.307 4.337-.599.852-1.241 1.653-1.882 2.383l-.068.078H11zM18.182 6.002l-1.419 1.286c-1.031.935-1.075 2.501-.096 3.48l1.877 1.877c.976.976 2.553.954 3.513-.045l5.65-5.874-.721-.693-5.65 5.874c-.574.596-1.507.609-2.086.031l-1.877-1.877c-.574-.574-.548-1.48.061-2.032l1.419-1.286-.672-.741z" />,
    text: <path d="M8 6.5c0-.28.22-.5.5-.5H14v16h-2v1h5v-1h-2V6h5.5c.28 0 .5.22.5.5V9h1V6.5c0-.83-.67-1.5-1.5-1.5h-12C7.67 5 7 5.67 7 6.5V9h1V6.5Z" />,
    emoji: <path fillRule="evenodd" d="M24.13 14.65a6.2 6.2 0 0 0-.46-9.28c-2.57-2.09-6.39-1.71-8.75.6l-.92.91-.92-.9c-2.36-2.32-6.18-2.7-8.75-.61a6.2 6.2 0 0 0-.46 9.28l9.07 8.92c.58.57 1.53.57 2.12 0l9.07-8.92Zm-9.77 8.2 9.07-8.91a5.2 5.2 0 0 0-.39-7.8c-2.13-1.73-5.38-1.45-7.42.55L14 8.29l-1.62-1.6c-2.03-2-5.29-2.28-7.42-.55a5.2 5.2 0 0 0-.4 7.8l9.08 8.91c.2.2.52.2.72 0Z" />,
    measure: <path transform="rotate(-45 14 14)" d="M2 9.75a1.5 1.5 0 0 0-1.5 1.5v5.5a1.5 1.5 0 0 0 1.5 1.5h24a1.5 1.5 0 0 0 1.5-1.5v-5.5a1.5 1.5 0 0 0-1.5-1.5zm0 1h3v2.5h1v-2.5h3.25v3.9h1v-3.9h3.25v2.5h1v-2.5h3.25v3.9h1v-3.9H22v2.5h1v-2.5h3a.5.5 0 0 1 .5.5v5.5a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5v-5.5a.5.5 0 0 1 .5-.5z" />,
    zoomIn: <path d="M17.646 18.354l4 4 .708-.708-4-4zM12.5 21a8.5 8.5 0 1 1 0-17 8.5 8.5 0 0 1 0 17zm0-1a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM9 13h7v-1H9zM13 16V9h-1v7z" />,
    magnet: <path d="M14 10a2 2 0 0 0-2 2v11H6V12c0-4.416 3.584-8 8-8s8 3.584 8 8v11h-6V12a2 2 0 0 0-2-2zm-3 2a3 3 0 0 1 6 0v10h4V12c0-3.864-3.136-7-7-7s-7 3.136-7 7v10h4V12zM6.5 18h5v1h-5zm10 0h5v1h-5z" />,
    keepDrawing: <path d="M17.27 4.56a2.5 2.5 0 0 0-3.54 0l-.58.59-9 9-1 1-.15.14V20h4.7l.15-.15 1-1 9-9 .59-.58a2.5 2.5 0 0 0 0-3.54l-1.17-1.17Zm-2.83.7a1.5 1.5 0 0 1 2.12 0l1.17 1.18a1.5 1.5 0 0 1 0 2.12l-.23.23-3.3-3.29.24-.23Zm-.94.95 3.3 3.29-8.3 8.3-3.3-3.3 8.3-8.3Zm-9 9 3.3 3.29-.5.5H4v-3.3l.5-.5Zm16.5.29a1.5 1.5 0 0 0-3 0V18h4.5c.83 0 1.5.67 1.5 1.5v4c0 .83-.67 1.5-1.5 1.5h-6a1.5 1.5 0 0 1-1.5-1.5v-4c0-.83.67-1.5 1.5-1.5h.5v-2.5a2.5 2.5 0 0 1 5 0v.5h-1v-.5ZM16.5 19a.5.5 0 0 0-.5.5v4c0 .28.22.5.5.5h6a.5.5 0 0 0 .5-.5v-4a.5.5 0 0 0-.5-.5h-6Zm2.5 4v-2h1v2h-1Z" />,
    lock: <path d="M9.877 3.607a3.997 3.997 0 0 1 5.508 1.27l.026.043-.848.53-.01-.017-.005.004a2.998 2.998 0 0 0-5.474 2.226 3 3 0 0 0 .302.79l.08.133L10.964 11H19.5l.256.012A2.5 2.5 0 0 1 22 13.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 6 20.5v-7a2.5 2.5 0 0 1 2.244-2.488L8.5 11h1.27L8.612 9.15a4 4 0 0 1-.58-1.645 4 4 0 0 1 1.845-3.898M8.5 12A1.5 1.5 0 0 0 7 13.5v7A1.5 1.5 0 0 0 8.5 22h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5zm5.5 3a1 1 0 0 1 1 1v2a1 1 0 0 1-2 0v-2a1 1 0 0 1 1-1" />,
    hide: <><path fill="none" stroke="currentColor" d="M4 10s3-7 9-7 9 7 9 7-3 7-9 7-9-7-9-7Z" /><circle fill="none" stroke="currentColor" cx="13" cy="10" r="3" /><path fill="none" stroke="currentColor" d="m15 24 2-3c2-2 5 1 3 3h-5Zm6-5 1-1m-1 1 2 2 2-2" /></>,
    remove: <path d="M18 7h5v1h-2.01l-1.33 14.64a1.5 1.5 0 0 1-1.5 1.36H9.84a1.5 1.5 0 0 1-1.49-1.36L7.01 8H5V7h5V6c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v1Zm-6-2a1 1 0 0 0-1 1v1h6V6a1 1 0 0 0-1-1h-4ZM8.02 8l1.32 14.54a.5.5 0 0 0 .5.46h8.33a.5.5 0 0 0 .5-.46L19.99 8H8.02Z" />,
  };
  if (groupId && getOfficialDrawingToolGlyph(groupId, tool)) {
    return <OfficialDrawingToolGlyph groupId={groupId} toolId={tool} size={28} />;
  }
  const glyph = paths[tool];
  if (glyph) return <svg width="28" height="28" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">{glyph}</svg>;
  return <DrawingToolIcon iconKey={getDrawingToolManifestEntry(tool as DrawingTool).iconKey} size={28} />;
}
