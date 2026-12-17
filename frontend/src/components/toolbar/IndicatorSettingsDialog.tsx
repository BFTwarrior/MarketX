"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  editingIndicatorIdAtom, activeIndicatorsAtom, setEditingIndicatorAtom, updateIndicatorAtom,
} from "@/store/chartStore";
import type { IndicatorInputValue, IndicatorInputValues, IndicatorStyleValue } from "@/types";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { loadIndicatorDefinition } from "@/services/indicatorDefinitions";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import {
  coerceFieldValue, compactStyleValues, currentFieldValue, defaultInputValues,
  defaultStyleValues, initialDraft, type SettingsDraft, type SettingsTab,
} from "./indicatorSettingsModel";
import { CheckboxRow } from "./IndicatorFieldControls";
import { InputGroups } from "./IndicatorInputGroups";
import { CommonStyleOptions, StyleGroups } from "./IndicatorStyleGroups";

/**
 * Shared indicator settings dialog.
 *
 * Every tab is generated from the backend indicator definition. The browser
 * owns field rendering only; it has no catalog names, defaults, or formulas.
 */

function useIndicatorEditor() {
  const editingId = useAtomValue(editingIndicatorIdAtom);
  const indicators = useAtomValue(activeIndicatorsAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const updateIndicator = useSetAtom(updateIndicatorAtom);
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } =
    useDraggableDialog();

  const indicator = indicators.find((item) => item.id === editingId);
  const [loaded, setLoaded] = useState<{
    owner: typeof indicator;
    definition: IndicatorRuntimeDefinition;
    failed: boolean;
  } | null>(null);
  const definition = loaded?.owner === indicator ? loaded?.definition : undefined;
  const loadFailed = loaded?.failed ?? false;
  const [activeTab, setActiveTab] = useState<SettingsTab>("inputs");
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  // Must run before the early return below: useI18n used to sit after it,
  // so closing the indicator being edited changed the hook count between
  // renders and tripped React rules-of-hooks.
  const { t, indicatorDisplayName } = useI18n();

  useEffect(() => {
    if (!indicator) {
      setLoaded(null);
      return;
    }
    setLoaded(null);
    let cancelled = false;
    loadIndicatorDefinition({
      indicatorType: indicator.type,
      sourceCode: indicator.sourceCode,
    })
      .then((next) => {
        if (!cancelled) setLoaded({ owner: indicator, definition: next, failed: false });
      })
      .catch(() => {
        if (cancelled) return;
        const fallback: IndicatorRuntimeDefinition = {
          type: indicator.type,
          name: indicator.name || indicator.type,
          overlay: !indicator.separatePane,
          inputs: [],
          styles: [],
          requiresHistoryContext: indicator.requiresHistoryContext ?? false,
          sourceAvailable: Boolean(indicator.sourceCode),
        };
        setLoaded({ owner: indicator, definition: fallback, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [indicator]);

  useEffect(() => {
    if (!indicator || !definition) {
      setDraft(null);
      return;
    }
    setDraft(initialDraft(indicator, definition));
    setActiveTab("inputs");
  }, [definition, indicator]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && editingId) setEditingIndicator(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingId, setEditingIndicator]);

  if (
    typeof document === "undefined" ||
    !editingId ||
    !indicator ||
    !definition ||
    !draft
  ) {
    return null;
  }

  return {
    indicator, editingId, setEditingIndicator, updateIndicator, indicatorDisplayName,
    definition, loadFailed, draft, setDraft, activeTab, setActiveTab, t, dialogRef, dialogStyle,
    dragHandleProps, dragHandleClassName,
  };
}

type Editor = NonNullable<ReturnType<typeof useIndicatorEditor>>;

function draftActions(editor: Editor) {
  const { definition, draft, setDraft, updateIndicator, editingId, setEditingIndicator } = editor;
  const inputFields = definition.inputs;
  const styleFields = definition.styles;
  const close = () => setEditingIndicator(null);

  const updateInputValue = (key: string, value: IndicatorInputValue) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            inputValues: { ...current.inputValues, [key]: value },
          }
        : current,
    );
  };

  const updateStyleValue = (key: string, value: IndicatorStyleValue) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            styleValues: { ...current.styleValues, [key]: value },
          }
        : current,
    );
  };

  const resetDefaults = () => {
    setDraft({
      visible: true,
      inputValues: defaultInputValues(inputFields),
      styleValues: defaultStyleValues(styleFields),
    });
  };

  const save = () => {
    if (editor.loadFailed) return;
    const inputValues: IndicatorInputValues = {};
    for (const field of inputFields) {
      inputValues[field.key] = coerceFieldValue(
        field,
        currentFieldValue(field, draft.inputValues),
      );
    }
    updateIndicator({
      id: editingId,
      patch: {
        inputValues,
        styleValues: compactStyleValues(styleFields, draft.styleValues),
        visible: draft.visible,
        separatePane: !definition.overlay,
        name: definition.shortTitle || definition.name,
        requiresHistoryContext: definition.requiresHistoryContext,
      },
    });
    close();
  };
  return { close, resetDefaults, save, updateInputValue, updateStyleValue };
}

function SettingsFields({ editor, actions }: { editor: Editor; actions: ReturnType<typeof draftActions> }) {
  const { activeTab, definition, draft, setDraft, t } = editor;
  const { updateInputValue, updateStyleValue } = actions;
  const inputFields = definition.inputs;
  const styleFields = definition.styles;
  return (
    <div data-dialog-body className="min-h-[220px] flex-1 overflow-auto px-5 pb-5 pt-5">
      {activeTab === "inputs" && (
        <div className="space-y-5">
          <InputGroups
            fields={inputFields}
            values={draft.inputValues}
            onChange={updateInputValue}
          />
        </div>
      )}

      {activeTab === "style" && (
        <div className="space-y-5">
          <StyleGroups
            fields={styleFields}
            values={draft.styleValues}
            onChange={updateStyleValue}
          />
          <CommonStyleOptions
            values={draft.styleValues}
            onChange={updateStyleValue}
            t={t}
          />
        </div>
      )}

      {activeTab === "visibility" && (
        <div className="space-y-5">
          <CheckboxRow
            label={t("indicatorSettings.visible")}
            checked={draft.visible}
            onChange={(checked) =>
              setDraft((current) => current ? { ...current, visible: checked } : current)
            }
          />
        </div>
      )}
    </div>
  );
}

export function IndicatorSettingsDialog() {
  const editor = useIndicatorEditor();
  if (!editor) return null;
  const {
    indicator, definition, indicatorDisplayName, activeTab, setActiveTab, t,
    dialogRef, dialogStyle, dragHandleProps, dragHandleClassName,
  } = editor;
  const actions = draftActions(editor);
  const { close } = actions;

  const rawTitle =
    definition.shortTitle || indicator.name || definition.name || indicator.type;
  const title = indicatorDisplayName(definition.type || indicator.type, rawTitle);

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "inputs", label: t("indicatorSettings.tab.inputs") },
    { id: "style", label: t("indicatorSettings.tab.style") },
    { id: "visibility", label: t("indicatorSettings.tab.visibility") },
  ];

  return createPortal(
    <div
      className="platform-dialog-overlay fixed inset-0 z-1100 flex items-center justify-center bg-(--scrim) backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={dialogRef}
        style={dialogStyle}
        role="dialog"
        aria-modal="true"
        aria-label={`${title} settings`}
        className="platform-dialog flex max-h-[min(760px,calc(100dvh-32px))] w-[min(540px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-terminal-border-strong bg-terminal-raised text-ink shadow-floating"
      >
        <header
          data-dialog-header
          {...dragHandleProps}
          className={cn(
            "flex h-16 shrink-0 items-center justify-between px-5",
            dragHandleClassName,
          )}
        >
          <h2 className="min-w-0 truncate text-[20px] font-semibold leading-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink"
            aria-label="Close"
            title="Close"
          >
            <X size={24} strokeWidth={1.5} />
          </button>
        </header>

        <div data-dialog-tabs className="shrink-0 px-5">
          <div className="flex border-b-[3px] border-terminal-border">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative mr-6 h-9 text-[15px] font-semibold text-ink-muted transition-colors hover:text-ink",
                  activeTab === tab.id && "text-ink",
                )}
              >
                {tab.label}
                {activeTab === tab.id && (
                  <span className="absolute bottom-[-3px] left-0 h-[3px] w-full rounded-full bg-brand" />
                )}
              </button>
            ))}
          </div>
        </div>

        {editor.loadFailed ? (
          <div role="alert" className="px-5 py-6 text-sm text-ink">
            Indicator settings could not load. Close and reopen to retry.
          </div>
        ) : (
          <SettingsFields editor={editor} actions={actions} />
        )}

        <SettingsFooter editor={editor} actions={actions} />
      </div>
    </div>,
    document.body,
  );
}

function SettingsFooter({ editor, actions }: { editor: Editor; actions: ReturnType<typeof draftActions> }) {
  const { t } = editor;
  const { close, save, resetDefaults } = actions;
  return (
    <footer data-dialog-footer className="flex h-[54px] shrink-0 items-center justify-between border-t border-terminal-border px-5">
      <button
        type="button"
        onClick={resetDefaults}
        disabled={editor.loadFailed}
        className="disabled:cursor-default disabled:opacity-50 flex h-[34px] min-w-[104px] items-center gap-2 rounded-md border border-terminal-border-strong bg-terminal-raised px-3 text-[13px] font-medium text-ink transition-colors hover:border-brand hover:bg-terminal-raised"
      >
        {t("drawingSettings.applyDefaults")}
        <ChevronDown size={15} />
      </button>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={close}
          className="h-[34px] rounded-md border border-terminal-border-strong bg-transparent px-3.5 text-[14px] font-semibold text-ink transition-colors hover:bg-terminal-hover"
        >
          {t("common.cancel")}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={editor.loadFailed}
          className="disabled:cursor-default disabled:opacity-50 h-[34px] rounded-md border border-terminal-border-strong bg-brand px-4 text-[14px] font-semibold text-(--accent-contrast) transition-colors hover:bg-brand-hover"
        >
          {t("common.ok")}
        </button>
      </div>
    </footer>
  );
}
