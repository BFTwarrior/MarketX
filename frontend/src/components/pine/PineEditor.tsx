"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Edit3,
  FilePlus2,
  ScrollText,
  Settings,
  X,
} from "lucide-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { authStatusAtom } from "@/store/authStore";
import {
  addCustomIndicatorFromScriptAtom,
  candlesAtom,
  deletePineScriptAtom,
  loadPineScriptAtom,
  newPineScriptAtom,
  pineEditorScriptIdAtom,
  pineEditorSourceAtom,
  pineEditorTitleAtom,
  pineScriptsAtom,
  savePineScriptAtom,
  togglePineFavoriteAtom,
} from "@/store/chartStore";
import { logAtom, logsAtom } from "@/store/uiStore";
import {
  compilePineRuntime,
  getPineRuntimeMeta,
} from "@/services/api/resources/pineRuntimeApi";
import { localStore } from "@/services/storage";
import { useI18n } from "@/hooks/useI18n";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import type { PineScriptMeta } from "@/services/pineRuntimeTypes";
import type { CustomIndicatorScript } from "@/types";
import { cn } from "@/utils/cn";
import { canUsePrivatePineWorkspace } from "@/services/privateWorkspaceAccess";
import {
  TvPineAddToChartIcon,
  TvPineCloudSaveIcon,
  TvPineConsoleIcon,
  TvPineMoreDotsIcon,
  TvPineSquiggleIcon,
} from "./PineIcons";
import {
  DEFAULT_PINE_EDITOR_SETTINGS,
  tokenizePineLine,
  type PineEditorSettings,
  type PineTokenKind,
} from "./pineSyntaxModel";
import { PineEditorSettingsModal } from "./PineEditorSettingsModal";
import { PineScriptsDrawer } from "./PineScriptsDrawer";

const PINE_SETTINGS_STORAGE_KEY = "pine-editor-settings";

const PINE_CODE_FONT =
  'Menlo, "Ubuntu Mono", Consolas, "Liberation Mono", "Courier New", monospace';

const TOKEN_COLOR_CLASS: Record<PineTokenKind, string> = {
  comment: "text-[#9c9c9c] dark:text-[#787b86]",
  string: "text-[#388e3c] dark:text-[#66bb6a]",
  keyword: "text-[#2962ff] dark:text-[#5b9cf6]",
  builtin: "text-[#cc2929] dark:text-[#ef5350]",
  number: "text-[#089981] dark:text-[#4db6ac]",
  plain: "text-ink",
};

interface EditorStatus {
  kind: "idle" | "ok" | "error";
  customText?: string;
  key?: "pine.savedStatus" | "pine.addedStatus" | "pine.loadedStatus" | "pine.deletedStatus";
  name?: string;
}

function cursorCoordinates(text: string, selectionStart: number): { line: number; col: number } {
  const before = text.slice(0, Math.max(0, selectionStart));
  const lines = before.split("\n");
  return {
    line: lines.length,
    col: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

/**
 * TradingView-aligned Pine Script editor mounted in the right sidebar.
 * Mirrors TradingView's compact action toolbar, syntax highlighting, editor
 * settings modal, script library drawer, and compile log console while
 * omitting unsupported cloud community publishing.
 */
export function PineEditor({ onClose }: { onClose?: () => void }) {
  const { t } = useI18n();
  const authStatus = useAtomValue(authStatusAtom);
  const [scriptId] = useAtom(pineEditorScriptIdAtom);
  const [title, setTitle] = useAtom(pineEditorTitleAtom);
  const [source, setSource] = useAtom(pineEditorSourceAtom);
  const candles = useAtomValue(candlesAtom);
  const scripts = useAtomValue(pineScriptsAtom);
  const appLogs = useAtomValue(logsAtom);
  const saveScript = useSetAtom(savePineScriptAtom);
  const addCustomIndicator = useSetAtom(addCustomIndicatorFromScriptAtom);
  const loadScript = useSetAtom(loadPineScriptAtom);
  const deleteScript = useSetAtom(deletePineScriptAtom);
  const toggleFavorite = useSetAtom(togglePineFavoriteAtom);
  const newScript = useSetAtom(newPineScriptAtom);
  const doLog = useSetAtom(logAtom);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState<EditorStatus>({ kind: "idle" });
  const [dirty, setDirty] = useState(false);
  const [unsupportedFeatures, setUnsupportedFeatures] = useState<string[]>([]);
  const [cursor, setCursor] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [query, setQuery] = useState("");
  const [scriptsOpen, setScriptsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [editorSettings, setEditorSettings] = useState<PineEditorSettings>(() => ({
    ...DEFAULT_PINE_EDITOR_SETTINGS,
    ...localStore.get<Partial<PineEditorSettings>>(PINE_SETTINGS_STORAGE_KEY, {}),
  }));
  const [meta, setMeta] = useState<PineScriptMeta>({
    name: "Untitled script",
    overlay: true,
    version: 6,
  });

  useEffect(() => {
    let cancelled = false;
    getPineRuntimeMeta(source)
      .then((next) => {
        if (!cancelled) setMeta(next);
      })
      .catch(() => {
        if (!cancelled) setMeta({ name: "Untitled script", overlay: true, version: 6 });
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    if (!moreOpen) return;
    const closeMenu = () => setMoreOpen(false);
    window.addEventListener("pointerdown", closeMenu);
    return () => window.removeEventListener("pointerdown", closeMenu);
  }, [moreOpen]);

  const lines = useMemo(() => source.split("\n"), [source]);
  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(1, lines.length) }, (_, index) => index + 1),
    [lines.length],
  );
  const tokenizedLines = useMemo(
    () => (editorSettings.syntaxHighlight ? lines.map(tokenizePineLine) : []),
    [editorSettings.syntaxHighlight, lines],
  );

  const filteredScripts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scripts
      .filter((script) => {
        if (!q) return true;
        return (
          script.name.toLowerCase().includes(q) ||
          script.sourceCode.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt,
      );
  }, [query, scripts]);

  const trimmedTitle = title.trim();
  const rawTitle =
    (trimmedTitle && trimmedTitle !== "Untitled script"
      ? trimmedTitle
      : meta.name) || "Untitled script";
  const displayTitle =
    rawTitle === "Untitled script" ? t("pine.untitled") : rawTitle;

  const statusText = status.customText
    ? status.customText
    : status.key
      ? t(status.key, status.name ? { name: status.name } : undefined)
      : "";

  const syncScroll = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (gutterRef.current) gutterRef.current.scrollTop = textarea.scrollTop;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = textarea.scrollTop;
      highlightRef.current.scrollLeft = textarea.scrollLeft;
    }
  };

  const updateCursorFromElement = (el: HTMLTextAreaElement) => {
    setCursor(cursorCoordinates(el.value, el.selectionStart ?? 0));
  };

  const saveCurrentScript = () =>
    saveScript({
      id: scriptId,
      name: rawTitle,
      sourceCode: source,
    });

  const handleSave = async () => {
    const saved = await saveCurrentScript();
    setDirty(false);
    setStatus({ kind: "ok", key: "pine.savedStatus", name: saved.name });
    doLog("info", `Saved Pine script: ${saved.name}`);
  };

  const handleRun = async () => {
    const preview = await compilePineRuntime({
      scriptId: "preview",
      sourceCode: source,
      candles: candles.slice(-500),
    }).catch((error) => ({
      meta,
      result: { id: "preview", series: [] },
      errors: [error instanceof Error ? error.message : t("pine.compileFailed")],
      unsupportedFeatures: [] as string[],
    }));
    const unsupported = preview.unsupportedFeatures ?? [];
    setUnsupportedFeatures(unsupported);
    if (preview.errors.length > 0) {
      const message = preview.errors[0];
      setStatus({ kind: "error", customText: message });
      setConsoleOpen(true);
      doLog("error", `Pine compile failed: ${message}`);
      return;
    }

    const saved = await saveCurrentScript();
    await addCustomIndicator(saved);
    setDirty(false);
    setStatus({ kind: "ok", key: "pine.addedStatus", name: saved.name });
    doLog("info", `Added Pine indicator: ${saved.name}`);
  };

  const handleLoad = async (script: CustomIndicatorScript) => {
    await loadScript(script.id);
    setDirty(false);
    setStatus({ kind: "idle", key: "pine.loadedStatus", name: script.name });
    setUnsupportedFeatures([]);
    setScriptsOpen(false);
  };

  const handleAddSaved = async (script: CustomIndicatorScript) => {
    await addCustomIndicator(script);
    setStatus({ kind: "ok", key: "pine.addedStatus", name: script.name });
    doLog("info", `Added Pine indicator: ${script.name}`);
  };

  const handleDelete = async (script: CustomIndicatorScript) => {
    await deleteScript(script.id);
    setStatus({ kind: "idle", key: "pine.deletedStatus", name: script.name });
  };

  const handleApplySettings = (next: PineEditorSettings) => {
    setEditorSettings(next);
    localStore.set(PINE_SETTINGS_STORAGE_KEY, next);
  };

  const handleSourceKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? start;
    const nextValue = `${source.slice(0, start)}    ${source.slice(end)}`;
    setSource(nextValue);
    setDirty(true);
    setStatus({ kind: "idle" });
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      const caret = start + 4;
      textareaRef.current.selectionStart = caret;
      textareaRef.current.selectionEnd = caret;
      updateCursorFromElement(textareaRef.current);
    });
  };

  const pineConsoleLogs = useMemo(
    () => appLogs.filter((entry) => /pine/i.test(entry.msg)).slice(0, 20),
    [appLogs],
  );

  if (!canUsePrivatePineWorkspace(authStatus)) {
    return null;
  }

  return (
    <div
      className="relative flex h-full min-h-0 flex-col bg-terminal-panel"
      data-pine-editor="sidebar"
    >
      {/* Top title row aligned with TradingView's minimal "Pine Editor" header */}
      <div className="flex h-9 shrink-0 items-center justify-between px-3">
        <span className="truncate text-[13px] font-medium text-ink">
          {t("pine.title")}
        </span>
        {onClose ? (
          <IconButton
            label={t("pine.closeEditor")}
            onClick={onClose}
            data-pine-close
          >
            <X size={16} />
          </IconButton>
        ) : null}
      </div>

      {/* Main action toolbar matching TradingView: [~] script selector, Add to chart, Save, More (...) */}
      <div className="relative flex h-10 shrink-0 items-center gap-1 border-b border-terminal-border px-2 pb-1">
        <button
          type="button"
          data-pine-scripts-trigger
          aria-expanded={scriptsOpen}
          onClick={() => setScriptsOpen((open) => !open)}
          className="flex h-[30px] min-w-0 flex-1 items-center gap-0.5 rounded-md px-1 text-left text-[13px] font-semibold text-ink transition-colors hover:bg-terminal-hover"
        >
          <TvPineSquiggleIcon />
          <span className="truncate">{displayTitle}</span>
          <ChevronDown
            size={13}
            className={cn(
              "tv-chevron-spring shrink-0 text-ink-muted",
              scriptsOpen && "rotate-180",
            )}
          />
        </button>

        <button
          type="button"
          data-pine-add-to-chart
          onClick={() => void handleRun()}
          className="flex h-[30px] shrink-0 items-center gap-1 rounded-md border border-terminal-border-strong bg-terminal-panel px-2 text-[12px] font-medium text-ink transition-colors hover:bg-terminal-hover"
        >
          <TvPineAddToChartIcon />
          <span>{t("pine.addToChart")}</span>
        </button>

        <button
          type="button"
          data-pine-save
          onClick={() => void handleSave()}
          className={cn(
            "flex h-[30px] shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium transition-colors hover:bg-terminal-hover",
            dirty ? "text-[#2962ff]" : "text-ink-muted hover:text-ink",
          )}
        >
          <TvPineCloudSaveIcon />
          <span>{t("pine.save")}</span>
        </button>

        <div className="relative shrink-0" onPointerDown={(event) => event.stopPropagation()}>
          <IconButton
            label={t("pine.moreMenu")}
            onClick={() => setMoreOpen((open) => !open)}
            className="h-[30px] w-[30px] rounded-md border border-terminal-border-strong"
            data-pine-more-trigger
          >
            <TvPineMoreDotsIcon />
          </IconButton>
          {moreOpen ? (
            <div
              role="menu"
              data-pine-more-menu
              className="absolute right-0 top-full z-40 w-48 rounded-lg border border-terminal-border bg-terminal-panel p-1 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                data-pine-open-settings
                onClick={() => {
                  setMoreOpen(false);
                  setSettingsOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12px] text-ink hover:bg-terminal-hover"
              >
                <Settings size={14} className="shrink-0 text-ink-muted" />
                <span>{t("pine.settings.menuItem")}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  setScriptsOpen(true);
                  requestAnimationFrame(() => renameInputRef.current?.focus());
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12px] text-ink hover:bg-terminal-hover"
              >
                <Edit3 size={14} className="shrink-0 text-ink-muted" />
                <span>{t("pine.renameScript")}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-pine-new
                onClick={() => {
                  setMoreOpen(false);
                  newScript();
                  setDirty(false);
                  setUnsupportedFeatures([]);
                  setStatus({ kind: "idle" });
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12px] text-ink hover:bg-terminal-hover"
              >
                <FilePlus2 size={14} className="shrink-0 text-ink-muted" />
                <span>{t("pine.newScript")}</span>
              </button>
              <div className="my-1 h-px bg-terminal-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  setConsoleOpen((open) => !open);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12px] text-ink hover:bg-terminal-hover"
              >
                <ScrollText size={14} className="shrink-0 text-ink-muted" />
                <span>{t("pine.consoleTitle")}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {unsupportedFeatures.length > 0 && (
        <div
          className="shrink-0 border-b border-terminal-border bg-terminal-panel-2 px-3 py-1.5 text-xs text-ink-muted"
          data-pine-unsupported
        >
          {t("pine.unsupportedNotice", { list: unsupportedFeatures.join(", ") })}
        </div>
      )}

      {/* Code editor surface matching TradingView 13px/18px Monaco typography & 64px gutter */}
      <div
        className="relative flex min-h-0 flex-1 overflow-hidden bg-terminal-panel font-mono text-[13px] leading-[18px]"
        style={{ fontFamily: PINE_CODE_FONT }}
      >
        <div
          ref={gutterRef}
          className="w-[64px] shrink-0 overflow-hidden bg-terminal-panel py-2 text-right text-[12px] text-ink-faint select-none"
        >
          {lineNumbers.map((line) => (
            <div
              key={line}
              className={cn(
                "h-[18px] pr-4 tabular-nums",
                line === cursor.line && "font-medium text-ink",
              )}
            >
              {line}
            </div>
          ))}
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          {editorSettings.lineGuide && (
            <div
              aria-hidden="true"
              data-pine-line-guide
              className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-terminal-border"
              style={{ left: "calc(80ch + 12px)" }}
            />
          )}

          {editorSettings.syntaxHighlight && (
            <pre
              ref={highlightRef}
              aria-hidden="true"
              style={{ fontFamily: PINE_CODE_FONT }}
              className={cn(
                "pointer-events-none absolute inset-0 m-0 overflow-hidden px-3 py-2 font-mono text-[13px] leading-[18px] font-medium",
                editorSettings.wordWrap
                  ? "whitespace-pre-wrap break-words"
                  : "whitespace-pre",
              )}
            >
              {tokenizedLines.map((tokens, lineIdx) => (
                <div
                  key={lineIdx}
                  className={cn(
                    "min-h-[18px]",
                    lineIdx + 1 === cursor.line && "bg-[#2962ff]/[0.06]",
                  )}
                >
                  {tokens.length === 0 ? " " : tokens.map((tok, tokIdx) => (
                    <span key={tokIdx} className={TOKEN_COLOR_CLASS[tok.kind]}>
                      {tok.text}
                    </span>
                  ))}
                </div>
              ))}
            </pre>
          )}

          <textarea
            ref={textareaRef}
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setDirty(true);
              setStatus({ kind: "idle" });
              updateCursorFromElement(event.currentTarget);
            }}
            onKeyDown={handleSourceKeyDown}
            onKeyUp={(event) => updateCursorFromElement(event.currentTarget)}
            onClick={(event) => updateCursorFromElement(event.currentTarget)}
            onSelect={(event) => updateCursorFromElement(event.currentTarget)}
            onScroll={syncScroll}
            spellCheck={false}
            style={{ fontFamily: PINE_CODE_FONT }}
            wrap={editorSettings.wordWrap ? "soft" : "off"}
            aria-label={t("pine.sourceAria")}
            className={cn(
              "relative z-10 h-full w-full resize-none overflow-auto bg-transparent px-3 py-2 font-mono text-[13px] leading-[18px] font-medium outline-hidden selection:bg-[#2962ff]/20",
              editorSettings.syntaxHighlight
                ? "text-transparent caret-ink"
                : "text-ink",
            )}
          />
        </div>

        {editorSettings.minimap && (
          <div
            aria-hidden="true"
            data-pine-minimap
            className="w-7 shrink-0 overflow-hidden border-l border-terminal-border/60 bg-terminal-panel px-1 py-2 select-none"
          >
            {lines.slice(0, 120).map((line, index) => {
              const widthPct = Math.min(100, Math.max(12, line.trim().length * 2));
              const isComment = line.trim().startsWith("//");
              return (
                <div
                  key={index}
                  className={cn(
                    "mb-[2px] h-[2px] rounded-full",
                    isComment
                      ? "bg-ink-faint/35"
                      : "bg-[#2962ff]/45",
                  )}
                  style={{ width: `${widthPct}%` }}
                />
              );
            })}
          </div>
        )}
      </div>

      {consoleOpen && (
        <div
          className="max-h-32 shrink-0 overflow-y-auto border-t border-terminal-border bg-terminal-panel-2 px-3 py-2 text-xs"
          data-pine-console
        >
          <div className="mb-1 flex items-center justify-between font-semibold text-ink">
            <span>{t("pine.consoleTitle")}</span>
            <button
              type="button"
              onClick={() => setConsoleOpen(false)}
              aria-label={t("pine.consoleToggle")}
              className="text-ink-muted hover:text-ink"
            >
              <X size={12} />
            </button>
          </div>
          {status.kind === "error" && statusText ? (
            <div className="font-mono text-bear">{statusText}</div>
          ) : pineConsoleLogs.length === 0 ? (
            <div className="text-ink-faint">{t("pine.consoleEmpty")}</div>
          ) : (
            pineConsoleLogs.map((entry) => (
              <div
                key={entry.id}
                className={cn(
                  "truncate font-mono",
                  entry.level === "error" ? "text-bear" : "text-ink-muted",
                )}
              >
                [{new Date(entry.time).toLocaleTimeString([], { hour12: false })}] {entry.msg}
              </div>
            ))
          )}
        </div>
      )}

      {/* Bottom status bar matching TradingView: [>_] console left, cursor/version right */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-terminal-border bg-terminal-panel px-2 text-xs text-ink-muted">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            data-pine-console-toggle
            onClick={() => setConsoleOpen((open) => !open)}
            title={t("pine.consoleToggle")}
            aria-label={t("pine.consoleToggle")}
            aria-pressed={consoleOpen}
            className={cn(
              "flex h-5 w-7 items-center justify-center rounded text-ink-muted hover:bg-terminal-hover hover:text-ink",
              consoleOpen && "bg-terminal-hover text-ink",
            )}
          >
            <TvPineConsoleIcon />
          </button>
          {statusText && (
            <span
              className={cn(
                "truncate",
                status.kind === "ok" && "text-bull",
                status.kind === "error" && "text-bear",
              )}
              title={statusText}
            >
              {statusText}
            </span>
          )}
        </div>
        <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
          {t("pine.cursorPos", cursor)} &nbsp; Pine Script® v{meta.version ?? 6}
        </span>
      </div>

      {scriptsOpen ? (
        <PineScriptsDrawer
          scripts={filteredScripts}
          activeScriptId={scriptId}
          title={title}
          query={query}
          renameInputRef={renameInputRef}
          onTitleChange={(nextTitle) => {
            setTitle(nextTitle);
            setDirty(true);
          }}
          onQueryChange={setQuery}
          onClose={() => setScriptsOpen(false)}
          onToggleFavorite={(id) => toggleFavorite(id)}
          onLoad={handleLoad}
          onAdd={handleAddSaved}
          onDelete={handleDelete}
        />
      ) : null}

      {settingsOpen ? (
        <PineEditorSettingsModal
          initial={editorSettings}
          onClose={() => setSettingsOpen(false)}
          onApply={handleApplySettings}
        />
      ) : null}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  className,
  children,
  ...props
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: label,
    placement: "bottom",
    disabled,
  });

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={tooltipOpen ? undefined : label}
        aria-label={label}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink disabled:cursor-default disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}
