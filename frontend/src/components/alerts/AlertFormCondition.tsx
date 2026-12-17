import type { RefObject } from "react";
import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { fmtPrice } from "@/utils/format";

/** TV's operator list: two-way crossing first, then the directional variants. */
export type OperatorValue = "cross" | "crossUp" | "crossDown" | "above" | "below";

const OPERATORS: readonly OperatorValue[] = ["cross", "crossUp", "crossDown", "above", "below"];

export const OPERATOR_LABEL: Record<OperatorValue, string> = {
  cross: "Crossing",
  crossUp: "Crossing up",
  crossDown: "Crossing down",
  above: "Above",
  below: "Below",
};

export type ConditionRow = {
  key: string;
  operator: OperatorValue;
  price: string;
};

/** TV prints grouped prices ("80,472.4"); parse the same text back. */
export function parseTargetPrice(value: string): number {
  return Number(value.replace(/,/g, "").trim());
}

export function formatTargetPrice(value: number, precision: number): string {
  return fmtPrice(value, precision);
}

interface AlertFormConditionProps {
  copy: (text: string) => string;
  rows: ConditionRow[];
  isDrawingTarget: boolean;
  channelLocked: boolean;
  geometryLocked: boolean;
  canAddCondition: boolean;
  priceEditedRef: RefObject<boolean>;
  precision: number;
  livePrice: number | undefined;
  updateRow: (key: string, patch: Partial<ConditionRow>) => void;
  stepPrice: (key: string, direction: 1 | -1) => void;
  removeRow: (key: string) => void;
  addRow: () => void;
}

export function AlertFormCondition({
  copy,
  rows,
  isDrawingTarget,
  channelLocked,
  geometryLocked,
  canAddCondition,
  priceEditedRef,
  precision,
  livePrice,
  updateRow,
  stepPrice,
  removeRow,
  addRow,
}: AlertFormConditionProps) {
  return (
    <div className="grid grid-cols-[131px_minmax(0,1fr)] items-start">
      <span className="pt-[9px] text-sm text-ink-muted">{copy("Condition")}</span>
      <div className="space-y-2">
        <div
          aria-label="Condition type"
          data-testid="alert-condition-type"
          className="flex h-[34px] items-center rounded-lg border border-transparent bg-terminal-panel-3 px-2 text-sm text-ink"
        >
          {isDrawingTarget ? copy("Drawing target") : copy("Price")}
        </div>

        {rows.map((row, index) => (
          <AlertFormConditionRow
            key={row.key}
            copy={copy}
            row={row}
            index={index}
            rowCount={rows.length}
            channelLocked={channelLocked}
            geometryLocked={geometryLocked}
            priceEditedRef={priceEditedRef}
            precision={precision}
            livePrice={livePrice}
            updateRow={updateRow}
            stepPrice={stepPrice}
            removeRow={removeRow}
          />
        ))}

        <div className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={addRow}
            disabled={!canAddCondition}
            title={
              canAddCondition
                ? copy("Add condition")
                : copy("Multiple conditions are not available while editing")
            }
            data-testid="alert-add-condition"
            className="inline-flex items-center gap-1 text-sm text-[#2962ff] hover:opacity-80 disabled:cursor-default disabled:text-ink-faint"
          >
            <Plus size={14} />
            {copy("Add condition")}
          </button>
          <span
            aria-hidden
            title={copy("Each condition is checked against the live price")}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-ink-faint text-xs font-semibold leading-none text-ink-faint"
          >
            ?
          </span>
        </div>
      </div>
    </div>
  );
}

interface AlertFormConditionRowProps {
  copy: (text: string) => string;
  row: ConditionRow;
  index: number;
  rowCount: number;
  channelLocked: boolean;
  geometryLocked: boolean;
  priceEditedRef: RefObject<boolean>;
  precision: number;
  livePrice: number | undefined;
  updateRow: (key: string, patch: Partial<ConditionRow>) => void;
  stepPrice: (key: string, direction: 1 | -1) => void;
  removeRow: (key: string) => void;
}

function AlertFormConditionRow({
  copy,
  row,
  index,
  rowCount,
  channelLocked,
  geometryLocked,
  priceEditedRef,
  precision,
  livePrice,
  updateRow,
  stepPrice,
  removeRow,
}: AlertFormConditionRowProps) {
  return (
    <div className="space-y-2" data-testid="alert-condition-row">
      <div className="relative min-w-0">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint">
          <CrossingGlyph />
        </span>
        <select
          aria-label="Condition operator"
          data-testid={index === 0 ? "alert-operator-select" : undefined}
          value={row.operator}
          disabled={channelLocked}
          onChange={(event) =>
            updateRow(row.key, {
              operator: event.target.value as OperatorValue,
            })
          }
          className="h-[34px] w-full appearance-none rounded-lg border border-terminal-border bg-terminal-panel-2 pl-8 pr-8 text-sm text-ink outline-hidden hover:bg-terminal-hover focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15 disabled:opacity-60"
        >
          {OPERATORS.map((value) => (
            <option key={value} value={value}>
              {copy(OPERATOR_LABEL[value])}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
        />
      </div>
      <div className="relative min-w-0">
        <input
          aria-label="Target price"
          data-testid={index === 0 ? "alert-price-input" : `alert-price-input-${index}`}
          type="text"
          inputMode="decimal"
          autoFocus={index === 0}
          value={row.price}
          disabled={geometryLocked && index === 0}
          onChange={(event) => {
            priceEditedRef.current = true;
            updateRow(row.key, { price: event.target.value });
          }}
          onBlur={() => {
            const parsed = parseTargetPrice(row.price);
            if (Number.isFinite(parsed) && parsed > 0) {
              updateRow(row.key, {
                price: formatTargetPrice(parsed, precision),
              });
            }
          }}
          placeholder={livePrice != null ? `Live ${formatTargetPrice(livePrice, precision)}` : "Price"}
          className="h-[34px] w-full rounded-lg border border-terminal-border bg-terminal-panel-2 px-2 pr-7 text-sm tabular-nums text-ink outline-hidden placeholder:text-ink-faint focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15 disabled:opacity-60"
        />
        {rowCount === 1 && (
          <div className="absolute right-1 top-1/2 flex h-[32px] w-[18px] -translate-y-1/2 flex-col items-center justify-center">
            <button
              type="button"
              aria-label={copy("Increase price")}
              title={copy("Increase price")}
              onClick={() => stepPrice(row.key, 1)}
              className="flex h-4 w-full items-center justify-center rounded-[3px] text-ink-faint outline-hidden hover:bg-terminal-hover hover:text-ink"
            >
              <ChevronUp size={11} />
            </button>
            <button
              type="button"
              aria-label={copy("Decrease price")}
              title={copy("Decrease price")}
              onClick={() => stepPrice(row.key, -1)}
              className="flex h-4 w-full items-center justify-center rounded-[3px] text-ink-faint outline-hidden hover:bg-terminal-hover hover:text-ink"
            >
              <ChevronDown size={11} />
            </button>
          </div>
        )}
        {rowCount > 1 && (
          <button
            type="button"
            onClick={() => removeRow(row.key)}
            aria-label={copy("Remove condition")}
            title={copy("Remove condition")}
            className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint hover:bg-terminal-hover hover:text-bear"
          >
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function CrossingGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2.5 5.5 13.5 10.5M2.5 10.5 13.5 5.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
