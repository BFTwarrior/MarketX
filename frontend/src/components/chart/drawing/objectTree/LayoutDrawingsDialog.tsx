import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { ArrowDownWideNarrow, ChevronRight, Trash2, X } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { backendSessionAtom } from "@/store/authStore";
import { activeLayoutIdAtom, layoutsAtom } from "@/store/layoutStore";
import { activeLocalLayoutAtom } from "@/store/localLayoutStore";
import { drawingsAtom, drawingLayoutIdAtom, resolvedChartTimeZoneAtom, symbolAtom } from "@/store/chartStore";
import { DRAWINGS_KEY_PREFIX } from "@/store/chart/chartKernel";
import { readDrawingRegistry } from "@/store/chart/drawingPersistence";
import { localStore } from "@/services/storage";
import { cn } from "@/utils/cn";
import type { Drawing, DrawingSyncMode } from "@/types";
import { drawingSyncMode } from "../persistence/drawingSyncScope";
import { DrawingToolIcon } from "../DrawingToolIcon";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { drawingObjectLabel } from "./drawingObjectTree";
import { modifiedTime } from "./modifiedTime";
import { useTreeRemoval } from "./useTreeLayers";

const modes = ["global", "layout-symbol", "chart-only"] as const;
const labels = ["全局同步", "已在布局内同步", "未同步"];
const emptyTitles = ["还没有全局同步绘图。", "还没有在布局内同步的绘图。", "目前还没有未同步的绘图"];

function useRegistry(mode: DrawingSyncMode) {
  const drawings = useAtomValue(drawingsAtom);
  const symbol = useAtomValue(symbolAtom);
  const layout = useAtomValue(drawingLayoutIdAtom);
  const online = !!useAtomValue(backendSessionAtom);
  return useMemo(() => {
    const symbols = new Set([symbol]);
    if (!online) {
      for (const key of localStore.keysByPrefix(DRAWINGS_KEY_PREFIX)) symbols.add(key.slice(DRAWINGS_KEY_PREFIX.length));
    }
    const current = new Set(drawings.map(d => d.id));
    return [...symbols].flatMap(name => {
      const entries = new Map<string, Drawing>();
      if (!online) {
        for (const d of readDrawingRegistry(name)) {
          if (d.sync && d.sync.mode !== "global" && d.sync.layoutId !== layout) continue;
          entries.set(d.id, d);
        }
      }
      if (name === symbol) for (const d of drawings) entries.set(d.id, d);
      const items = [...entries.values()].filter(d => drawingSyncMode(d) === mode);
      return items.length ? [{ name, items, canRemove: (d: Drawing) => name === symbol && current.has(d.id) }] : [];
    });
  }, [drawings, symbol, layout, mode, online]);
}

function useLayoutName() {
  const local = useAtomValue(activeLocalLayoutAtom);
  const active = useAtomValue(activeLayoutIdAtom);
  const layouts = useAtomValue(layoutsAtom);
  const cloud = useAtomValue(backendSessionAtom);
  return cloud ? layouts.find(layout => layout.id === active)?.name : local?.name;
}

export function LayoutDrawingsDialog({ close }: { close: () => void }) {
  const { t, language, drawingSyncModeText } = useI18n();
  const zh = language === "zh";
  const name = useLayoutName();
  const [mode, setMode] = useState<DrawingSyncMode>("layout-symbol");
  const registry = useRegistry(mode);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = t("drawing.manageAll");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal?.();
    return () => element.close?.();
  }, []);
  return createPortal(
    <dialog ref={dialog} open={typeof HTMLDialogElement.prototype.showModal !== "function" || undefined}
      aria-label={title} onCancel={close} onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") close();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
      className="fixed inset-0 m-auto h-[540px] max-h-[calc(100vh-24px)] w-[480px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[20px] border-0 bg-terminal-panel p-0 text-ink shadow-[0_2px_10px_#0002] outline-none backdrop:bg-transparent">
      <div className="flex h-full flex-col">
        <header className="px-5 pt-5">
          <h2 className="text-xl font-semibold leading-6">{title}</h2>
          <button aria-label={t("chartSettings.cancel")} className="absolute top-5 right-5 grid size-7 place-items-center rounded hover:bg-terminal-hover" onClick={close}><X size={22} strokeWidth={1.5} /></button>
          <div className="mt-2 truncate text-base leading-[26px]">{name || t("savedLayout.untitled")}</div>
          <div className="mt-8 mb-3 flex gap-1">
            {modes.map((id, index) => (
              <button key={id} aria-pressed={mode === id} className={cn("h-7 rounded-full px-3 text-sm",
                mode === id ? "bg-[#222] font-semibold text-white dark:bg-white dark:text-black" : "bg-terminal-hover hover:brightness-95")}
                onClick={() => setMode(id)}>{zh ? labels[index] : drawingSyncModeText(id, { label: id, description: "" }).label}</button>
            ))}
          </div>
        </header>
        <section className="min-h-0 flex-1 overflow-auto">
          {registry.map(row => <RegistryRow key={mode + row.name} {...row} />)}
          {!registry.length && <div className="flex h-full flex-col items-center justify-center px-3 text-center">
            <svg width="68" height="68" viewBox="0 0 68 68" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <ellipse cx="34" cy="16" rx="19" ry="8" /><ellipse cx="34" cy="9" rx="10" ry="6" className="fill-terminal-panel" />
              <path d="M20 21 3 65m45-44 17 44M22 57l-4-9 15-8 1-8 8 5 3 6-6 2 1 9-4 1-3-6-7 3 2 7-3 1-5-8" />
            </svg>
            <strong className="mt-4 text-lg">{zh ? emptyTitles[modes.indexOf(mode)] : t("objectTree.empty")}</strong>
            {zh && <p className="mt-2 text-sm">{mode === "chart-only" ? "您创建但未同步的绘图将显示在此处。" : "您在布局中同步的绘图将显示在此处。"}</p>}
          </div>}
        </section>
      </div>
    </dialog>, document.body,
  );
}

function RegistryRow({ name, items, canRemove }: ReturnType<typeof useRegistry>[number]) {
  const { t, locale, language, drawingToolName } = useI18n();
  const remove = useTreeRemoval();
  const symbol = useAtomValue(symbolAtom);
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const [expanded, setExpanded] = useState(false);
  const [reverse, setReverse] = useState(false);
  const ordered = [...items].sort((a, b) => ((b.updatedAt ?? 0) - (a.updatedAt ?? 0)) * (reverse ? -1 : 1));
  const trash = (members: Drawing[], label: string) => (
    <button className="grid size-7 place-items-center rounded hover:bg-neutral-400/20 disabled:opacity-30"
      aria-label={t("objectTree.delete") + " " + label} disabled={!members.every(canRemove)}
      onClick={() => remove(members)}><Trash2 size={15} strokeWidth={1.4} /></button>
  );
  return (
    <div>
      <div className={cn("group flex h-[50px] items-center pr-4", symbol === name ? "bg-[#222] text-white" : "hover:bg-terminal-hover")}>
        <button aria-expanded={expanded} className="flex h-full min-w-0 flex-1 items-center gap-2 pl-4 text-left" onClick={() => setExpanded(!expanded)}>
          <ChevronRight className={cn("opacity-60", expanded && "rotate-90")} size={18} />
          <span className="truncate text-sm font-semibold">{name}<small className="block text-xs font-normal opacity-60">{items.length}{language === "zh" ? "个绘图" : " drawings"}</small></span>
        </button>
        <button aria-label={language === "zh" ? "按修改时间排序" : "Sort by modification time"} onClick={() => setReverse(!reverse)}
          className={cn("grid size-7 place-items-center", reverse && "rotate-180", !expanded && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100")}>
          <ArrowDownWideNarrow size={15} /></button>
        {trash(items, name)}
      </div>
      {expanded && ordered.map(d => {
        const label = drawingObjectLabel(d, drawingToolName);
        return <div key={d.id} className="flex h-[50px] items-center gap-5 pr-4 pl-[42px] hover:bg-terminal-hover">
          <DrawingToolIcon iconKey={getDrawingToolManifestEntry(d.tool).iconKey} size={26} />
          <span className="min-w-0 flex-1 truncate text-sm">{label}
            <small className="block text-xs text-ink-muted">{modifiedTime(d.updatedAt, timeZone, locale).join(" ")}</small>
          </span>
          {trash([d], label)}
        </div>;
      })}
    </div>
  );
}
