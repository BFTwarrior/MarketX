"use client";

import type { AppLanguage } from "@/i18n/localization";
import { CloudOff, Star } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { userFacingErrorMessage } from "@/services/feedback/errorReporter";
import { backendSessionAtom } from "@/store/authStore";
import {
  activeLayoutIdAtom,
  deleteActiveLayoutAtom,
  layoutsAtom,
  loadLayoutAtom,
  makeActiveLayoutDefaultAtom,
  overwriteActiveLayoutAtom,
} from "@/store/layoutStore";
import {
  chartLayoutPresetAtom,
  chartSyncOptionsAtom,
  setChartLayoutPresetAtom,
  setChartSyncOptionAtom,
} from "@/store/replayLayoutStore";
import { logAtom } from "@/store/uiStore";
import { cn } from "@/utils/cn";
import { LAYOUT_MENU_PRESETS, LayoutPresetGlyph, layoutMenuLabel } from "./LayoutPresetGlyph";
import { ToolbarButton } from "./ToolbarButton";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";

export type LayoutMenuActionRunner = (action: () => Promise<unknown>, success: string) => Promise<void>;

export function TopToolbarLayoutMenu({
  saveCurrentLayout,
  runLayoutAction,
}: {
  saveCurrentLayout: () => void;
  runLayoutAction: LayoutMenuActionRunner;
}) {
  const { language, t } = useI18n();
  const backendSession = useAtomValue(backendSessionAtom);
  const chartLayoutPreset = useAtomValue(chartLayoutPresetAtom);
  const chartSyncOptions = useAtomValue(chartSyncOptionsAtom);
  const setChartSyncOption = useSetAtom(setChartSyncOptionAtom);
  const setChartLayoutPreset = useSetAtom(setChartLayoutPresetAtom);
  const layouts = useAtomValue(layoutsAtom);
  const activeLayoutId = useAtomValue(activeLayoutIdAtom);
  const loadLayout = useSetAtom(loadLayoutAtom);
  const overwriteActiveLayout = useSetAtom(overwriteActiveLayoutAtom);
  const makeActiveLayoutDefault = useSetAtom(makeActiveLayoutDefaultAtom);
  const deleteActiveLayout = useSetAtom(deleteActiveLayoutAtom);
  const doLog = useSetAtom(logAtom);
  const { requestConfirm } = usePlatformDialog();
  const activeLayout = layouts.find((layout) => layout.id === activeLayoutId);

  return (
    <Dropdown
      width={428}
      panelClassName="tv-toolbar-menu"
      trigger={(open) => (
        <ToolbarButton
          size="icon"
          active={open}
          data-toolbar-control="layout"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={
            activeLayout?.name ? `${t("toolbar.layout")}: ${activeLayout.name}` : t("toolbar.layout")
          }
          title={activeLayout?.name ?? t("toolbar.layout")}
        >
          <ToolbarReferenceIcon name="layout" size={28} />
        </ToolbarButton>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={layoutMenuLabel("Layout", language)} className="px-3 text-ink">
          <LayoutPresetRows
            language={language}
            chartLayoutPreset={chartLayoutPreset}
            setChartLayoutPreset={setChartLayoutPreset}
            close={close}
          />
          <LayoutSyncOptions
            language={language}
            chartLayoutPreset={chartLayoutPreset}
            chartSyncOptions={chartSyncOptions}
            setChartSyncOption={setChartSyncOption}
          />
          <div className="my-2 border-t border-terminal-border" />
          <LayoutSavedSection
            language={language}
            backendSession={Boolean(backendSession)}
            layouts={layouts}
            activeLayout={activeLayout}
            activeLayoutId={activeLayoutId}
            loadLayout={loadLayout}
            doLog={doLog}
            saveCurrentLayout={saveCurrentLayout}
            overwriteActiveLayout={overwriteActiveLayout}
            makeActiveLayoutDefault={makeActiveLayoutDefault}
            deleteActiveLayout={deleteActiveLayout}
            requestConfirm={requestConfirm}
            runLayoutAction={runLayoutAction}
            close={close}
          />
        </div>
      )}
    </Dropdown>
  );
}

function LayoutPresetRows({
  language,
  chartLayoutPreset,
  setChartLayoutPreset,
  close,
}: {
  language: AppLanguage;
  chartLayoutPreset: import("@/store/replayLayoutStore").ChartLayoutPreset;
  setChartLayoutPreset: (preset: import("@/store/replayLayoutStore").ChartLayoutPreset) => void;
  close: () => void;
}) {
  return (
    <div data-layout-icon-rows>
      {[1, 2, 3, 4].map((count) => (
        <div
          key={count}
          data-layout-count={count}
          style={{ height: count === 1 ? 35 : 41, paddingTop: count === 1 ? 1 : 7 }}
          className="flex items-start border-b border-terminal-border"
        >
          <span className="flex h-[27px] w-[18px] shrink-0 items-center text-[12px] text-ink-muted">
            {count}
          </span>
          <div className="flex items-center gap-[10px]">
            {LAYOUT_MENU_PRESETS.filter((item) => item.count === count).map(
              ({ preset, label, zhLabel }) => (
                <button
                  key={preset}
                  type="button"
                  role="menuitemradio"
                  aria-checked={chartLayoutPreset === preset}
                  aria-label={language.startsWith("zh") ? zhLabel : label}
                  title={language.startsWith("zh") ? zhLabel : label}
                  onClick={() => {
                    setChartLayoutPreset(preset);
                    close();
                  }}
                  className={cn(
                    "flex shrink-0 items-center justify-center rounded-[4px] transition-colors",
                    preset === "four_left_pair" || preset === "four_right_pair"
                      ? "h-[25px] w-[27px]"
                      : "h-[27px] w-[29px]",
                    chartLayoutPreset === preset
                      ? "bg-terminal-pressed text-ink"
                      : "text-ink hover:bg-terminal-hover",
                  )}
                >
                  <LayoutPresetGlyph preset={preset} />
                </button>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function LayoutSyncOptions({
  language,
  chartLayoutPreset,
  chartSyncOptions,
  setChartSyncOption,
}: {
  language: AppLanguage;
  chartLayoutPreset: import("@/store/replayLayoutStore").ChartLayoutPreset;
  chartSyncOptions: import("@/store/replayLayoutStore").ChartSyncOptions;
  setChartSyncOption: (option: {
    key: "symbol" | "timeframe" | "crosshair" | "time" | "dateRange";
    enabled: boolean;
  }) => void;
}) {
  return (
    <div data-synchronization-options className="pb-2 pt-2">
      <div className="flex h-7 items-center text-xs text-ink-muted">
        {layoutMenuLabel("Sync to all charts", language)}
      </div>
      {(
        [
          { key: "symbol", label: "Symbol", description: "布局内所有图表上的商品更改" },
          { key: "timeframe", label: "Interval", description: "布局内所有图表的周期更改" },
          { key: "crosshair", label: "Crosshair", description: "十字线在布局内的所有图表之间同步" },
          { key: "time", label: "Time", description: "单击图表时，布局中的所有图表都会显示相同的时间点" },
          { key: "dateRange", label: "Date range", description: "布局内所有图表的日期范围发生变化" },
        ] as const
      ).map(({ key, label, description }) => (
        <div key={key} className="flex h-8 items-center gap-2 text-[14px] font-normal">
          <span>{layoutMenuLabel(label, language)}</span>
          <span
            title={description}
            aria-label={description}
            className="inline-flex size-[15px] items-center justify-center rounded-full bg-terminal-border-strong text-xs text-ink"
          >
            i
          </span>
          <button
            type="button"
            role="switch"
            aria-label={layoutMenuLabel(label, language)}
            aria-checked={chartSyncOptions[key]}
            disabled={chartLayoutPreset === "single"}
            onClick={() => setChartSyncOption({ key, enabled: !chartSyncOptions[key] })}
            className={cn(
              "ml-auto flex h-5 w-[38px] items-center rounded-full px-[3px] disabled:cursor-default disabled:opacity-50",
              chartSyncOptions[key] ? "justify-end bg-brand" : "justify-start bg-terminal-border-strong",
            )}
          >
            <span className="size-[14px] rounded-full bg-white" />
          </button>
        </div>
      ))}
    </div>
  );
}

type LayoutSavedSectionProps = {
  language: AppLanguage;
  backendSession: boolean;
  layouts: readonly import("@/services/api/resources/layoutsApi").BackendLayout[];
  activeLayout?: import("@/services/api/resources/layoutsApi").BackendLayout;
  activeLayoutId?: string | null;
  loadLayout: (layout: import("@/services/api/resources/layoutsApi").BackendLayout) => void;
  doLog: (level: "info" | "error", message: string) => void;
  saveCurrentLayout: () => void;
  overwriteActiveLayout: () => Promise<unknown>;
  makeActiveLayoutDefault: () => Promise<unknown>;
  deleteActiveLayout: () => Promise<unknown>;
  requestConfirm: ReturnType<typeof usePlatformDialog>["requestConfirm"];
  runLayoutAction: LayoutMenuActionRunner;
  close: () => void;
};

function LayoutSavedSection(props: LayoutSavedSectionProps) {
  const { language, backendSession, layouts, activeLayout, activeLayoutId } = props;
  return (
    <>
      <div className="flex h-7 items-center justify-between text-xs font-normal text-ink-muted">
        <span>{layoutMenuLabel("Saved layouts", language)}</span>
        {!backendSession && (
          <button
            type="button"
            disabled
            aria-label={layoutMenuLabel("Cloud layouts unavailable", language)}
            title={layoutMenuLabel("Cloud layouts unavailable", language)}
            className="flex h-6 w-6 items-center justify-center text-ink-muted disabled:cursor-default"
          >
            <CloudOff size={14} />
          </button>
        )}
      </div>
      {backendSession && (
        <>
          <SavedLayoutRows {...props} />
          <SavedLayoutActions {...props} />
        </>
      )}
    </>
  );
}

function SavedLayoutRows({
  language,
  layouts,
  activeLayoutId,
  loadLayout,
  doLog,
  close,
}: LayoutSavedSectionProps) {
  return (
    <>
      {layouts.length === 0 && (
        <div className="px-2 py-1.5 text-[12px] font-normal text-ink-muted">
          {layoutMenuLabel("No saved layouts", language)}
        </div>
      )}
      {layouts.map((layout) => (
        <MenuItem
          key={layout.id}
          active={layout.id === activeLayoutId}
          className={cn(
            "text-[14px] font-normal",
            layout.id === activeLayoutId &&
              "bg-terminal-pressed text-ink hover:bg-terminal-pressed hover:text-ink",
          )}
          onClick={() => {
            try {
              loadLayout(layout);
              doLog("info", `Layout loaded: ${layout.name}`);
              close();
            } catch (error) {
              doLog("error", `Layout load failed: ${userFacingErrorMessage(error, "invalid snapshot")}`);
            }
          }}
        >
          <span className="min-w-0 flex-1 truncate">{layout.name}</span>
          {layout.isDefault && <Star size={11} className="fill-current" />}
        </MenuItem>
      ))}
    </>
  );
}

function SavedLayoutActions({
  language,
  activeLayout,
  overwriteActiveLayout,
  makeActiveLayoutDefault,
  deleteActiveLayout,
  requestConfirm,
  runLayoutAction,
  saveCurrentLayout,
  close,
}: LayoutSavedSectionProps) {
  return (
    <>
      <MenuItem
        onClick={() => {
          close();
          saveCurrentLayout();
        }}
      >
        {layoutMenuLabel("Save current as…", language)}
      </MenuItem>
      <MenuItem
        disabled={!activeLayout}
        onClick={
          activeLayout
            ? () => {
                void runLayoutAction(overwriteActiveLayout, `Layout updated: ${activeLayout.name}`);
                close();
              }
            : undefined
        }
      >
        {layoutMenuLabel("Update selected", language)}
      </MenuItem>
      <MenuItem
        disabled={!activeLayout || activeLayout.isDefault}
        onClick={
          activeLayout && !activeLayout.isDefault
            ? () => {
                void runLayoutAction(makeActiveLayoutDefault, `Default layout: ${activeLayout.name}`);
                close();
              }
            : undefined
        }
      >
        {layoutMenuLabel("Make selected default", language)}
      </MenuItem>
      <MenuItem
        disabled={!activeLayout}
        className="text-red-400"
        onClick={
          activeLayout
            ? () => {
                const name = activeLayout.name;
                close();
                void requestConfirm({
                  title: `${layoutMenuLabel("Delete layout", language)} “${name}”?`,
                  description: layoutMenuLabel(
                    "This saved layout will be removed from your workspace.",
                    language,
                  ),
                  confirmLabel: layoutMenuLabel("Delete layout", language),
                  tone: "danger",
                }).then((accepted) => {
                  if (accepted) {
                    void runLayoutAction(deleteActiveLayout, `Layout deleted: ${name}`);
                  }
                });
              }
            : undefined
        }
      >
        {layoutMenuLabel("Delete selected", language)}
      </MenuItem>
    </>
  );
}
