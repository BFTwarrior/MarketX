"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronUp, Maximize, Minimize, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useI18n } from "@/hooks/useI18n";
import { bottomOpenAtom, bottomTabAtom, panelsAtom, setBottomOpenAtom, setPanelAtom } from "@/store/uiStore";
import { Resizer } from "@/components/ui/Resizer";
import { cn } from "@/utils/cn";

const HEADER_HEIGHT = 38;
const COLLAPSE_THRESHOLD = 64;
const MIN_OPEN_HEIGHT = 140;
const MAX_OPEN_HEIGHT = 560;
const actionClass = "grid size-[38px] shrink-0 place-items-center rounded-md text-ink hover:bg-toolbar-hover focus-ring";

export function BottomWorkspaceDock({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const open = useAtomValue(bottomOpenAtom);
  const tab = useAtomValue(bottomTabAtom);
  const height = useAtomValue(panelsAtom).bottom;
  const setOpen = useSetAtom(setBottomOpenAtom);
  const setPanel = useSetAtom(setPanelAtom);
  const [showCollapsedBar, setShowCollapsedBar] = useState(open);
  const [maximized, setMaximized] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const displayedHeight = preview ?? (open ? height : HEADER_HEIGHT);
  const showingContents = open || displayedHeight > COLLAPSE_THRESHOLD;

  useEffect(() => {
    if (open) setShowCollapsedBar(true);
    else setMaximized(false);
  }, [open]);

  if (!open && !showCollapsedBar) return null;

  function finishResize(size: number | null) {
    setPreview(null);
    if (size === null) return;
    if (size <= COLLAPSE_THRESHOLD) {
      if (open) setOpen(false);
      return;
    }
    setPanel("bottom", Math.max(MIN_OPEN_HEIGHT, size));
    if (!open) setOpen(true);
  }

  function closeDock() {
    // Closing removes the collapsed bar and clears transient dock state.
    setShowCollapsedBar(false);
    setPreview(null);
    setMaximized(false);
    setOpen(false);
  }

  function toggleMaximized() {
    if (!open) setOpen(true);
    setMaximized(!maximized);
  }

  return (
    <section
      data-bottom-dock
      data-bottom-open={open}
      className={maximized && open ? "absolute inset-0 z-30 flex min-h-0 flex-col overflow-hidden bg-terminal-panel" : "relative flex shrink-0 flex-col overflow-hidden bg-terminal-panel"}
      style={maximized && open ? undefined : { height: displayedHeight }}
    >
      {!maximized && (
        <div data-bottom-dock-divider className="absolute inset-x-0 top-0 z-20" onDoubleClick={() => setOpen(false)}>
          <Resizer axis="row" edge="bottom" min={HEADER_HEIGHT} max={MAX_OPEN_HEIGHT} value={displayedHeight} onChange={setPreview} onResizeEnd={finishResize} />
        </div>
      )}
      <div className="absolute right-0 top-0 z-10 flex">
        {/* User requirement: keep one chevron with spring rotation on toggle.
            On hover, lift it when collapsed and lower it when expanded. Never use a minus. */}
        <button
          type="button"
          className={cn(actionClass, "group/dock-toggle")}
          title={t(open ? "layout.collapseBottomPanel" : "layout.openBottomPanel")}
          aria-label={t(open ? "layout.collapseBottomPanel" : "layout.openBottomPanel")}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none grid place-items-center transition-transform duration-200 ease-out",
              open ? "group-hover/dock-toggle:translate-y-0.5" : "group-hover/dock-toggle:-translate-y-0.5",
            )}
          >
            <ChevronUp size={18} strokeWidth={1.25} className={cn("tv-chevron-spring", open && "rotate-180")} />
          </span>
        </button>
        <button type="button" className={actionClass} title={t(maximized ? "layout.restoreBottomPanel" : "layout.maximizeBottomPanel")} aria-label={t(maximized ? "layout.restoreBottomPanel" : "layout.maximizeBottomPanel")} onClick={toggleMaximized}>
          {maximized ? <Minimize size={18} strokeWidth={1.25} /> : <Maximize size={18} strokeWidth={1.25} />}
        </button>
        <button type="button" className={actionClass} title={t("layout.closeBottomPanel")} aria-label={t("layout.closeBottomPanel")} onClick={closeDock}>
          <X size={18} strokeWidth={1.25} />
        </button>
      </div>
      {showingContents ? children : (
        <button type="button" className="h-[38px] self-start px-3 text-sm text-ink hover:bg-toolbar-hover focus-ring" onClick={() => setOpen(true)}>
          {t(`panel.${tab}`)}
        </button>
      )}
    </section>
  );
}
