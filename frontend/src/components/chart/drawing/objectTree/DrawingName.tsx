import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAtomValue } from "jotai";
import { resolvedChartTimeZoneAtom } from "@/store/chartStore";
import { useI18n } from "@/hooks/useI18n";
import type { Drawing } from "@/types";
import { modifiedTime } from "./modifiedTime";

export function DrawingName({ drawing, label }: { drawing: Drawing; label: string }) {
  const { locale, language } = useI18n();
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const [rect, setRect] = useState<DOMRect>();
  const timer = useRef<number | undefined>(undefined);
  const clear = () => { window.clearTimeout(timer.current); setRect(undefined); };
  useEffect(() => {
    window.addEventListener("scroll", clear, true);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("scroll", clear, true);
    };
  }, []);
  const [date, clock] = modifiedTime(drawing.updatedAt, timeZone, locale);
  return (
    <span data-object-updated-at={date} className="min-w-0 flex-1 truncate"
      onMouseEnter={event => {
        if (event.buttons) return;
        const row = event.currentTarget.parentElement!;
        timer.current = window.setTimeout(() => setRect(row.getBoundingClientRect()), 550);
      }}
      onMouseLeave={clear} onPointerDown={clear}>
      {label}
      {rect && createPortal(
        <span role="tooltip" className="pointer-events-none fixed z-150 rounded bg-[#222] px-2 py-1 text-xs leading-[17px] text-white"
          style={{ right: window.innerWidth - rect.left + 4, top: rect.top - 2 }}>
          {language === "zh" ? "已修改：" : "Modified "}{date}<br />{clock}
          <span className="absolute top-4 -right-1 size-2 rotate-45 bg-[#222]" />
        </span>, document.body,
      )}
    </span>
  );
}
