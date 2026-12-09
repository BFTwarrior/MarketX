/**
 * TradingView's Style tab renders the line row as three compact controls:
 * colour swatch · width dropdown (40×22) · style dropdown (40×22).
 * These are the two 40×22 dropdowns; the swatch comes from the caller.
 */
import { Check, ChevronDown } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { LINE_WIDTH_OPTIONS, type LineStyle } from "@/types/drawing";
import { cn } from "@/utils/cn";

/**
 * Width ladder shared by every line-width entry point: TradingView's dropdown
 * offers exactly these four steps, and the object-settings panel uses the same
 * shared constant so no entry point can drift from the measured reference.
 */
export { LINE_WIDTH_OPTIONS };
const WIDTHS = LINE_WIDTH_OPTIONS;
const LINE_STYLES: { value: LineStyle; dash: string; label: string }[] = [
  { value: "solid", dash: "", label: "Line" },
  { value: "dashed", dash: "6 4", label: "Dashed line" },
  { value: "dotted", dash: "2 4", label: "Dotted line" },
];

const TRIGGER =
  "flex h-[22px] w-[40px] items-center justify-center gap-0.5 rounded-[4px] border border-terminal-border-strong bg-terminal-raised text-ink hover:border-brand";
const MENU =
  "popover-panel absolute left-0 top-full z-30 rounded-[6px] bg-terminal-raised py-1 shadow-[0_2px_4px_rgba(0,0,0,0.2)]";

export function LineWidthMini({
  value,
  open,
  onToggle,
  onChange,
  onClose,
}: {
  value: number;
  open: boolean;
  onToggle: () => void;
  onChange: (width: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t("drawingSettings.lineWidthAria")}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className={TRIGGER}
      >
        <svg width="18" height="6" viewBox="0 0 18 6" aria-hidden="true">
          <rect width="18" height={Math.min(value, 4)} y={(6 - Math.min(value, 4)) / 2} rx="0.5" fill="currentColor" />
        </svg>
        <ChevronDown size={10} className="text-ink-faint" />
      </button>
      {open && (
        <div className={cn(MENU, "w-[64px]")} onClick={(event) => event.stopPropagation()}>
          {WIDTHS.map((width) => (
            <button
              key={width}
              type="button"
              aria-label={`${width}px`}
              onClick={() => {
                onChange(width);
                onClose();
              }}
              className="flex h-7 w-full items-center gap-2 px-2 text-ink hover:bg-terminal-hover"
            >
              <svg width="18" height="6" viewBox="0 0 18 6" aria-hidden="true">
                <rect width="18" height={width} y={(6 - width) / 2} rx="0.5" fill="currentColor" />
              </svg>
              <span className="text-[12px] tabular-nums">{width}</span>
              {value === width && <Check size={11} className="ml-auto" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LineStyleMini({
  value,
  open,
  onToggle,
  onChange,
  onClose,
}: {
  value: LineStyle;
  open: boolean;
  onToggle: () => void;
  onChange: (style: LineStyle) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styleLabel = (item: (typeof LINE_STYLES)[number]) =>
    t(item.value === "solid" ? "drawingSettings.lineSolid" : item.value === "dashed" ? "drawingSettings.lineDashed" : "drawingSettings.lineDotted");
  const dash = LINE_STYLES.find((item) => item.value === value)?.dash || undefined;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t("drawingSettings.lineStyleAria")}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className={TRIGGER}
      >
        <svg width="18" height="6" viewBox="0 0 18 6" aria-hidden="true">
          <line x1="1" y1="3" x2="17" y2="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray={dash} />
        </svg>
        <ChevronDown size={10} className="text-ink-faint" />
      </button>
      {open && (
        <div className={cn(MENU, "w-[134px]")} onClick={(event) => event.stopPropagation()}>
          {LINE_STYLES.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-label={styleLabel(item)}
              onClick={() => {
                onChange(item.value);
                onClose();
              }}
              className="flex h-8 w-full items-center gap-2 px-3 text-[13px] text-ink hover:bg-terminal-hover"
            >
              <svg width="24" height="6" viewBox="0 0 24 6" aria-hidden="true">
                <line x1="1" y1="3" x2="23" y2="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray={item.dash || undefined} />
              </svg>
              <span>{styleLabel(item)}</span>
              {value === item.value && <Check size={12} className="ml-auto" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
