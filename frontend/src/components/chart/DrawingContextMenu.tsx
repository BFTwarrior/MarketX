"use client";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { drawingsAtom } from "@/store/chartStore";
import { useDrawingActions } from "./drawing/useDrawingActions";
import { cn } from "@/utils/cn";
import { useFloatingSurface } from "@/hooks/useFloatingSurface";
import { ChartPopupSurface } from "./ChartPopupSurface";

export interface DrawingMenuState {
  id: string;
  x: number;
  y: number;
}

interface Props {
  state: DrawingMenuState;
  children?: React.ReactNode;
  folder?: string;
  onClose: () => void;
}

/** Right-click context menu for a drawing on the chart. */
export function DrawingContextMenu({ state, onClose, children, folder }: Props) {
  const drawings = useAtomValue(drawingsAtom);
  const drawing = drawings.find((d) => d.id === state.id) ?? null;
  const items = useDrawingActions(drawing, onClose, !children);
  const { surfaceRef, layout } = useFloatingSurface({
    x: state.x,
    y: state.y,
  });

  if (typeof document === "undefined" || (!drawing && !folder)) return null;

  return createPortal(
    <ChartPopupSurface
      ref={surfaceRef}
      showDragHandle={!folder}
      dragLabel="Move drawing actions menu"
      resetKey={`${state.id}:${state.x}:${state.y}`}
      onDismiss={onClose}
      className={cn(
        "context-menu-pop fixed z-120 overflow-x-hidden overflow-y-auto border border-terminal-border",
        folder ? "min-w-[156px] rounded-xl bg-terminal-panel p-1.5 shadow-[0_2px_10px_#0002]"
          : "min-w-[190px] rounded-md bg-terminal-panel-2 py-1 shadow-2xl",
      )}
      style={{
        left: layout.x,
        top: layout.y,
        maxWidth: layout.maxWidth || undefined,
        maxHeight: layout.maxHeight || undefined,
      }}
      role="menu"
    >
      {!folder && <div className="px-3 py-1 text-2xs font-semibold text-ink-faint">
        {drawing?.tool}
      </div>}
      {!folder && <div className="my-1 h-px bg-terminal-border" />}
      {children}
      {!folder && items.map((it, i) =>
        "divider" in it && it.divider ? (
          <div key={i} className="my-1 h-px bg-terminal-border" />
        ) : (
          <button
            key={i}
            role="menuitem"
            onClick={it.onClick}
            className={cn(
              "flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors hover:bg-terminal-hover",
              "danger" in it && it.danger ? "text-bear" : "text-ink",
            )}
          >
            {it.icon}
            {it.label}
          </button>
        ),
      )}
    </ChartPopupSurface>,
    document.body,
  );
}
