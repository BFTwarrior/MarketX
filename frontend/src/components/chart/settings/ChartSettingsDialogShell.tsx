"use client";

import { type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { SettingsReferenceIcon } from "./SettingsReferenceIcon";
import styles from "./settingsReference.module.css";
import { cn } from "@/utils/cn";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { CHART_SETTINGS_TAB_IDS, type ChartSettingsTab } from "@/store/chartSettingsStore";

const sectionDetails: Record<ChartSettingsTab, { label: string }> = {
  symbol: { label: "商品代码" },
  status: { label: "状态行" },
  scales: { label: "坐标和线条" },
  appearance: { label: "版面" },
  trading: { label: "交易" },
  alerts: { label: "警报" },
  events: { label: "事件" },
};
const sections = CHART_SETTINGS_TAB_IDS.map((id) => ({ id, ...sectionDetails[id] }));

type Props = {
  activeTab: ChartSettingsTab;
  setActiveTab: (tab: ChartSettingsTab) => void;
  content: ReactNode;
  templateMenuOpen: boolean;
  hasTemplate: boolean;
  onToggleTemplateMenu: () => void;
  onResetToDefault: () => void;
  onLoadTemplate: () => void;
  onSaveTemplate: () => void;
  onClose: () => void;
  onApply: () => void;
  copy: (text: string) => string;
};

export function ChartSettingsDialogShell({
  activeTab,
  setActiveTab,
  content,
  templateMenuOpen,
  hasTemplate,
  onToggleTemplateMenu,
  onResetToDefault,
  onLoadTemplate,
  onSaveTemplate,
  onClose,
  onApply,
  copy,
}: Props) {
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } = useDraggableDialog<HTMLElement>();
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      data-chart-ui
      className="platform-dialog-overlay fixed inset-0 z-110 flex items-start justify-center overflow-y-auto bg-transparent px-3 py-[61px] sm:px-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={dialogRef}
        style={dialogStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chart-settings-title"
        className={cn(
          "platform-dialog flex w-[min(calc(100vw-24px),750px)] flex-col overflow-hidden rounded-[8px] border border-terminal-border bg-terminal-panel text-ink shadow-floating",
          styles.dialog,
        )}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header {...dragHandleProps} className={cn("flex h-[68px] shrink-0 items-center justify-between px-5", dragHandleClassName)}>
          <h2 id="chart-settings-title" className="text-[20px] font-semibold text-ink">{copy("设置")}</h2>
          <button type="button" onClick={onClose} aria-label={copy("关闭设置")} className="rounded-md p-1.5 text-ink hover:bg-terminal-hover">
            <X size={20} strokeWidth={1.7} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav role="tablist" aria-label={copy("图表设置分类")} className="w-[226px] shrink-0 overflow-y-auto pl-5 py-2 max-sm:w-[150px] max-sm:pl-2">
            {sections.map((section) => {
              const selected = activeTab === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(section.id)}
                  className={cn(
                    styles.referenceTab,
                    "group relative flex h-10 w-full items-center gap-1 rounded-[8px] pl-3 pr-4 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink max-sm:pl-1",
                    selected
                      ? "font-semibold"
                      : "text-ink hover:bg-terminal-hover/80",
                  )}
                >
                  <SettingsReferenceIcon tab={section.id} />
                  <span>{copy(section.label)}</span>
                </button>
              );
            })}
          </nav>
          <main role="tabpanel" aria-label={copy(sectionDetails[activeTab].label)} className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-6">
            <div className="space-y-4">{content}</div>
          </main>
        </div>

        <footer className="flex min-h-[67px] shrink-0 items-center justify-between gap-3 border-t border-terminal-border px-4 py-3 sm:px-5">
          <div className="relative">
            <button
              type="button"
              aria-expanded={templateMenuOpen}
              onClick={onToggleTemplateMenu}
              className="flex h-[34px] w-[100px] items-center justify-between rounded-[8px] border border-terminal-border-strong px-3 text-sm text-ink hover:bg-terminal-hover"
            >
              {copy("模板")} <ChevronDown aria-hidden="true" size={16} strokeWidth={1} />
            </button>
            {templateMenuOpen && (
              <div className="absolute bottom-11 left-0 z-20 min-w-48 rounded-md border border-terminal-border-strong bg-terminal-panel-2 p-1 shadow-floating">
                <button type="button" onClick={onResetToDefault} className="block w-full rounded px-3 py-2 text-left text-sm text-ink hover:bg-terminal-hover">{copy("应用默认模板")}</button>
                {hasTemplate && <button type="button" onClick={onLoadTemplate} className="block w-full rounded px-3 py-2 text-left text-sm text-ink hover:bg-terminal-hover">{copy("应用已保存模板")}</button>}
                <button type="button" onClick={onSaveTemplate} className="block w-full rounded px-3 py-2 text-left text-sm text-ink hover:bg-terminal-hover">{copy("保存当前设置为模板")}</button>
              </div>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="h-[34px] w-14 rounded-[8px] border border-current text-sm text-ink hover:bg-terminal-hover">{copy("取消")}</button>
            <button type="button" onClick={onApply} className="h-[34px] w-14 rounded-[8px] bg-ink text-sm font-medium text-terminal-panel hover:opacity-90">{copy("确认")}</button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
