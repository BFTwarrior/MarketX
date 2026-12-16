import { useState } from "react";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { Pencil, X } from "lucide-react";
import type { Drawing } from "@/types";
import { TF_SECONDS } from "@/types";
import { timeframeAtom } from "@/store/chartStore";
import { useDraggableDialog } from "@/hooks/useDraggableDialog";
import { useI18n } from "@/hooks/useI18n";
import { TrendlineColorThickness } from "../../ObjectSettingsTrendlineColorThickness";
import { DRAWING_INTERVAL_VISIBILITY_PRESETS, intervalVisibilityForPreset, type DrawingIntervalVisibilityPreset } from "../visibility/drawingIntervalVisibility";
import type { GroupNode } from "./drawingObjectTree";
import { cn } from "@/utils/cn";

export function shiftPoints(drawing: Drawing, price: string, bars: string, interval: number) {
  const amount = price.trim();
  const offset = bars.trim();
  if ((amount && !/^[+*/-]?\d+(?:\.\d+)?$/.test(amount)) || (offset && !/^[+-]?\d+$/.test(offset))) return;
  const value = Number(amount.replace(/^[*/]/, ""));
  const seconds = Number(offset) * interval;
  if (!Number.isSafeInteger(seconds) || !Number.isFinite(value) || (amount.startsWith("/") && !value)) return;
  const points = drawing.points.map(point => ({
    ...point,
    time: point.time + seconds,
    price: amount.startsWith("/") ? point.price / value : amount.startsWith("*") ? point.price * value : point.price + value,
  }));
  if (points.every(p => Number.isFinite(p.price) && Number.isFinite(p.time))) return points;
}

export function GroupSettings({ group, close, apply, rename }: {
  group: GroupNode;
  close: () => void;
  apply: (patch: (d: Drawing) => Partial<Drawing>) => void;
  rename: () => void;
}) {
  const { t, language } = useI18n();
  const zh = language === "zh";
  const { dialogRef, dialogStyle, dragHandleProps, dragHandleClassName } = useDraggableDialog();
  const [tab, setTab] = useState(0);
  const [style, setStyle] = useState<Partial<Drawing>>({});
  const [picker, setPicker] = useState(false);
  const [price, setPrice] = useState("");
  const [bars, setBars] = useState("");
  const [range, setRange] = useState<DrawingIntervalVisibilityPreset>();
  const timeframe = useAtomValue(timeframeAtom);
  const first = group.drawings[0];
  if (!first) return null;
  const interval = TF_SECONDS[timeframe];
  const shift = !!(price || bars);
  const valid = !shift || group.drawings.every(d => shiftPoints(d, price, bars, interval));
  const confirm = () => {
    if (!valid) return;
    apply(d => ({
      ...style,
      ...(range && { intervalVisibility: intervalVisibilityForPreset(range, timeframe) }),
      ...(shift && { points: shiftPoints(d, price, bars, interval) }),
    }));
    close();
  };
  const tabs = zh ? ["样式", "移位", "可见范围"] : ["Style", "Shift", "Visibility"];
  const mixed = group.drawings.some(d => d.color !== first.color);
  return createPortal(
    <div className="fixed inset-0 z-100 grid place-items-center" onPointerDown={e => { if (e.target === e.currentTarget) close(); }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape" && !picker) close(); }}>
      <div ref={dialogRef} style={dialogStyle} role="dialog" aria-label={group.name}
        className="w-[380px] max-w-[96vw] rounded-[20px] border border-terminal-border bg-terminal-panel px-5 pt-4 pb-4 text-sm text-ink shadow-lg">
        <header {...dragHandleProps} className={cn("flex h-9 items-center gap-3", dragHandleClassName)}>
          <strong className="truncate text-xl">{group.name}</strong>
          <button aria-label={t("objectTree.rename")} onClick={rename}><Pencil size={16} /></button>
          <button aria-label={t("chartSettings.cancel")} className="ml-auto" onClick={close}><X size={22} /></button>
        </header>
        <div className="flex h-12 items-end gap-6 border-b-4 border-terminal-border">
          {tabs.map((label, i) => <button key={i} autoFocus={!i} className={cn("-mb-1 h-10 border-b-4 text-base font-semibold",
            tab === i ? "border-current" : "border-transparent")} onClick={() => setTab(i)}>{label}</button>)}
        </div>
        <section className="my-6 flex min-h-[148px] flex-col gap-4">
          {tab === 0 && <>
            <div className="flex items-center gap-5">{zh ? "线形图" : "Line"}
              <TrendlineColorThickness color={style.color ?? (mixed ? "linear-gradient(90deg,blue,cyan,lime,yellow,red)" : first.color)}
                lineWidth={style.lineWidth ?? first.lineWidth} lineStyle={style.lineStyle ?? first.lineStyle ?? "solid"}
                open={picker} onToggle={() => setPicker(!picker)} onClose={() => setPicker(false)}
                onColorChange={color => setStyle({ ...style, color })} onWidthChange={lineWidth => setStyle({ ...style, lineWidth })}
                onStyleChange={lineStyle => setStyle({ ...style, lineStyle })} />
            </div>
            <label className="flex h-[34px] items-center gap-2">
              <input type="checkbox" className="size-[18px] accent-[#222]" checked={style.showPriceLabels ?? group.drawings.every(d => !!d.showPriceLabels)}
                onChange={e => setStyle({ ...style, showPriceLabels: e.target.checked })} />{t("drawingSettings.priceLabels")}
            </label>
            <label className="flex h-[34px] items-center gap-8">{zh ? "文本" : "Text"}
              <input type="color" className="size-[34px]" value={style.textColor ?? first.textColor ?? "#2962ff"}
                onChange={e => setStyle({ ...style, textColor: e.target.value })} />
            </label>
          </>}
          {tab === 1 && <>
            <div className="flex items-center gap-2">{zh ? "移位（价格，K线）" : "Price / bars"}
              <input value={price} placeholder="/2" className="h-9 w-20 rounded-lg border border-terminal-border px-2" onChange={e => setPrice(e.target.value)} />
              <input value={bars} placeholder="+1" className="h-9 w-20 rounded-lg border border-terminal-border px-2" onChange={e => setBars(e.target.value)} />
            </div>
            <p className="text-ink-muted">{zh ? "价格支持 +、−、×（*）、/。K 线偏移按当前周期的整数倍计算。" : "Use +, -, *, / for price and a whole number of bars."}</p>
          </>}
          {tab === 2 && DRAWING_INTERVAL_VISIBILITY_PRESETS.map(({ id, label }, i) =>
            <label key={id}><input className="mr-2" type="radio" name="visibility" checked={range === id} onChange={() => setRange(id)} />
              {zh ? ["所有周期", "当前周期", "当前及更高周期", "当前及更低周期"][i] : label}</label>)}
        </section>
        <footer className="flex gap-3">
          <button disabled className="mr-auto rounded-lg border border-terminal-border px-5 text-ink-faint">{zh ? "模板" : "Template"}</button>
          <button className="h-[34px] rounded-lg border px-3" onClick={close}>{t("chartSettings.cancel")}</button>
          <button className="rounded-lg bg-[#222] px-3 font-semibold text-white disabled:opacity-40" disabled={!valid} onClick={confirm}>{t("pine.settings.confirm")}</button>
        </footer>
      </div>
    </div>, document.body,
  );
}
