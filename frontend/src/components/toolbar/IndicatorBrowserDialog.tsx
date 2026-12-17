"use client";

import { createPortal } from "react-dom";
import { Boxes, ChartNoAxesCombined, Search, Sparkles, Star, UserRound, X } from "lucide-react";
import { cn } from "@/utils/cn";
import { trapFocusWithin } from "@/utils/focusManagement";
import { IndicatorDeleteDialog } from "./IndicatorDeleteDialog";
import { SidebarButton, SidebarGroup, TvPineMiniIcon } from "./indicatorMenuRows";
import { type IndicatorBrowser } from "./useIndicatorBrowser";
import { IndicatorSections } from "./IndicatorSections";

function IndicatorSidebar({ browser }: { browser: IndicatorBrowser }) {
  const { t, tab, selectTab, canUsePrivatePine, openPineEditor } = browser;
  return (
    <aside className="min-h-0 space-y-3 overflow-auto pr-1">
      <SidebarGroup label={t("indicatorMenu.personal")}>
        <SidebarButton
          active={tab === "favorites"}
          icon={<Star size={20} strokeWidth={1.7} />}
          label={t("indicatorMenu.favorites")}
          onClick={() => selectTab("favorites")}
        />
        {canUsePrivatePine ? (
          <SidebarButton
            active={tab === "myScripts"}
            icon={<UserRound size={20} strokeWidth={1.7} />}
            label={t("indicatorMenu.myScripts")}
            onClick={() => selectTab("myScripts")}
          />
        ) : (
          <p className="px-2 py-1 text-xs leading-4 text-ink-muted">
            {t("indicatorMenu.loginForScripts")}
          </p>
        )}
      </SidebarGroup>

      <SidebarGroup label={t("indicatorMenu.official")}>
        <SidebarButton
          active={tab === "technicals"}
          icon={<ChartNoAxesCombined size={20} strokeWidth={1.7} />}
          label={t("indicatorMenu.technicals")}
          onClick={() => selectTab("technicals")}
        />
        <SidebarButton
          active={tab === "smc"}
          icon={<Boxes size={20} strokeWidth={1.7} />}
          label="SMC"
          onClick={() => selectTab("smc")}
        />
      </SidebarGroup>

      <SidebarGroup label={t("indicatorMenu.featured")}>
        <SidebarButton
          active={tab === "featured"}
          icon={<Sparkles size={20} strokeWidth={1.7} />}
          label={t("indicatorMenu.featuredIndicators")}
          onClick={() => selectTab("featured")}
        />
      </SidebarGroup>

      {canUsePrivatePine && (
        <button
          type="button"
          onClick={openPineEditor}
          className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-brand transition-colors hover:bg-brand/10"
        >
          <TvPineMiniIcon size={18} />
          <span className="min-w-0 truncate">{t("indicatorMenu.openPineEditor")}</span>
        </button>
      )}
    </aside>
  );
}

export function IndicatorBrowserDialog({ browser }: { browser: IndicatorBrowser }) {
  const {
    closeBrowser, indicatorDialogDrag, t, query, setQuery, searchRef, deleteTarget,
    setDeleteTarget, confirmDeleteScript,
  } = browser;
  return createPortal(
    <div
      className="platform-dialog-overlay fixed inset-0 z-1000 flex items-center justify-center px-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeBrowser();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={indicatorDialogDrag.dialogRef}
        style={indicatorDialogDrag.dialogStyle}
        role="dialog"
        aria-modal="true"
        aria-label={t("indicatorMenu.title")}
        tabIndex={-1}
        onKeyDown={trapFocusWithin}
        className="platform-dialog platform-dialog--fullscreen mx-auto flex h-[min(638px,calc(100dvh-72px))] w-[min(calc(100vw-24px),840px)] flex-col overflow-hidden rounded-lg border border-terminal-border-strong bg-terminal-panel shadow-floating"
      >
        <header
          data-dialog-header
          {...indicatorDialogDrag.dragHandleProps}
          className={cn(
            "flex h-[68px] shrink-0 items-center justify-between pl-5 pr-4",
            indicatorDialogDrag.dragHandleClassName,
          )}
        >
          <h2 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">
            {t("indicatorMenu.title")}
          </h2>
          <button
            type="button"
            onClick={closeBrowser}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-brand"
            aria-label={t("common.close")}
            title={t("common.close")}
          >
            <X size={20} strokeWidth={1.6} />
          </button>
        </header>

        <div className="px-5">
          <div
            data-testid="indicator-search-control"
            className="flex h-10 items-center gap-2 rounded-lg border border-terminal-border bg-terminal-panel px-3 transition-[border-color,box-shadow] focus-within:border-brand"
          >
            <Search size={18} className="shrink-0 text-ink-muted" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t("indicatorMenu.searchPlaceholder")}
              placeholder={t("common.search")}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-hidden placeholder:text-ink-muted focus-visible:outline-hidden!"
            />
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[200px_1fr] gap-[10px] px-5 pb-4 pt-4">
          <IndicatorSidebar browser={browser} />
          <IndicatorSections browser={browser} />
        </div>
      </div>

      <IndicatorDeleteDialog
        target={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteScript}
      />
    </div>,
    document.body,
  );
}
