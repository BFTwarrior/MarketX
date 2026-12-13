import { ChevronDown, X } from "lucide-react";

interface AlertFormHeaderProps {
  mode: "create" | "edit";
  symbol: string;
  sortedSymbols: string[];
  copy: (text: string) => string;
  onSymbolChange: (symbol: string) => void;
  onClose: () => void;
}

export function AlertFormHeader({
  mode,
  symbol,
  sortedSymbols,
  copy,
  onSymbolChange,
  onClose,
}: AlertFormHeaderProps) {
  return (
    <div
      data-dialog-header
      className="flex h-[70px] shrink-0 items-center gap-2 border-b border-terminal-border px-5"
    >
      <span className="shrink-0 text-xl font-semibold text-ink">
        {mode === "edit" ? copy("Edit alert") : copy("Create alert")}
      </span>
      <div className="relative flex w-[160px] shrink-0 items-center">
        <span
          aria-hidden
          className="pointer-events-none absolute left-2 h-2 w-2 rounded-full bg-ink-muted"
        />
        <select
          aria-label="Alert symbol"
          data-testid="alert-symbol-select"
          value={symbol}
          disabled={mode === "edit"}
          onChange={(event) => onSymbolChange(event.target.value)}
          className="h-[34px] w-full appearance-none truncate rounded-lg border border-transparent bg-transparent pl-5 pr-7 text-base font-semibold text-ink outline-hidden hover:bg-terminal-hover focus:border-[#2962ff] disabled:opacity-80"
        >
          {sortedSymbols.map((id) => (
            <option key={id} value={id}>
              {id.split(":").pop() ?? id}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint"
        />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-4">
        <button
          type="button"
          data-testid="alert-popout"
          disabled
          aria-label={copy("Pop out alert")}
          className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg text-ink-faint"
        >
          <PopOutGlyph />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-terminal-hover hover:text-ink"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

function PopOutGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2.3" y="2.3" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <rect x="9.5" y="2.3" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <rect x="2.3" y="9.5" width="4.2" height="4.2" rx="0.7" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9.7 11.6h4M11.7 9.6v4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
