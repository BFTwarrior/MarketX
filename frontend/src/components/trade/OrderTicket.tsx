"use client";

import { formatPositionVolume, type Mt5AccountBasis, type Mt5CommissionType } from "@/services/positionLotSizing";
import { formatTicketRatio, type TicketLotMode } from "./tradeTicketMath";
import { fmtMoney, fmtPrice } from "@/utils/format";
import type { OrderType } from "@/types";
import { LiveOrderConfirmDialog } from "./LiveOrderConfirmDialog";
import { useOrderTicket } from "./useOrderTicket";

const ORDER_TYPES: OrderType[] = ["market", "limit", "stop"];

/** Desktop order ticket. Selecting a side only edits the draft. */
export function OrderTicket() {
  return <OrderTicketView {...useOrderTicket()} />;
}

function OrderTicketView({
  copy, draft, isMt5, issue, metrics, mt5Volume, mt5Account, sizingSymbolInfo,
  symbol, prec, referencePrice, accountName, unit, quoteCurrency, canEstimateMt5, simPreview,
  sideLabel, requireMt5Confirmation, submit, canCloseAll, confirmSimClose,
  requestCloseAll, cancelClose, confirmClose, pendingLive, cancelLive, confirmLive, liveOrderValid,
}: ReturnType<typeof useOrderTicket>) {
  const { type, setType, entry, setEntry, sl, setSl, tp, setTp, risk, setRisk,
    riskUnit, setRiskUnit, accountBasis, setAccountBasis, commission, setCommission,
    commissionType, setCommissionType, plannedSide, setPlannedSide, sizeMode, setSizeMode,
    quantity, setQuantity, mt5Lot, setMt5Lot, mt5LotMode, setMt5LotMode } = draft;
  return (
    <section data-order-ticket className="flex h-full min-h-0 flex-col overflow-y-auto">
      <header data-ticket-header>
        <div><h2>{copy.title}</h2><span>{accountName}</span></div>
        <div><strong>{symbol}</strong><span>{referencePrice > 0 ? fmtPrice(referencePrice, prec) : "—"}</span></div>
      </header>
      <div data-ticket-form>
        <div data-ticket-side role="group" aria-label={copy.direction}>
          {(["long", "short"] as const).map((side) => (
            <button key={side} type="button" data-side={side} aria-pressed={side === plannedSide} onClick={() => setPlannedSide(side)}>
              {side === "long" ? copy.buy : copy.sell}
            </button>
          ))}
        </div>
        <div data-ticket-types role="group" aria-label={copy.types}>
          {ORDER_TYPES.map((orderType) => (
            <button key={orderType} type="button" aria-pressed={type === orderType} onClick={() => setType(orderType)}>
              {copy[orderType]}
            </button>
          ))}
        </div>
        <p data-ticket-note>{copy[type === "market" ? "marketNote" : isMt5 ? type === "limit" ? "limitNote" : "stopNote" : "simTriggerNote"]}</p>
        {type !== "market" && (
          <TradeInput label={type === "limit" ? copy.limitPrice : copy.triggerPrice}
            value={entry} onChange={setEntry} placeholder={referencePrice > 0 ? fmtPrice(referencePrice, prec) : undefined} />
        )}
        {isMt5 ? (
          <div data-ticket-grid>
            <InlineSelect label={copy.lotMode} value={mt5LotMode} onChange={(value) => {
              if (value === "manual" && !mt5Lot) setMt5Lot(formatPositionVolume(metrics.positionSize, sizingSymbolInfo));
              setMt5LotMode(value as TicketLotMode);
            }} options={[{ value: "auto", label: copy.automatic }, { value: "manual", label: copy.manual }]} />
            <TradeInput label={mt5LotMode === "auto" ? copy.calculatedLot : copy.manualLot}
              value={mt5LotMode === "auto" && !issue ? formatPositionVolume(mt5Volume, sizingSymbolInfo)
                : mt5LotMode === "manual" ? mt5Lot : ""}
              onChange={setMt5Lot} readOnly={mt5LotMode === "auto"} />
          </div>
        ) : (
          <div data-ticket-grid>
            <InlineSelect label={copy.sizeMode} value={sizeMode} onChange={(value) => setSizeMode(value as TicketLotMode)}
              options={[{ value: "manual", label: copy.manualSize }, { value: "auto", label: copy.riskSize }]} />
            {sizeMode === "manual" ? <TradeInput label={unit ? copy.quantity + " (" + unit + ")" : copy.quantity}
              value={quantity} onChange={setQuantity} /> : <TradeInput label={copy.riskPercent} value={risk}
              onChange={setRisk} />}
          </div>
        )}
        <fieldset data-ticket-protection>
          <legend>{copy.protection} <small>{copy.optional}</small></legend>
          <div data-ticket-grid>
            <TradeInput label={copy.stopLoss} value={sl} onChange={setSl} />
            <TradeInput label={copy.takeProfit} value={tp} onChange={setTp} />
          </div>
        </fieldset>
        {isMt5 && <div data-ticket-grid>
          <TradeInput label={riskUnit === "%" ? copy.riskPercent : copy.riskAmount} value={risk} onChange={setRisk} />
          <InlineSelect label={copy.riskUnit} value={riskUnit} onChange={(value) => setRiskUnit(value as "%" | "amount")} options={[{ value: "%", label: "%" }, { value: "amount", label: copy.money }]} />
          <InlineSelect label={copy.accountBasis} value={accountBasis} onChange={(value) => setAccountBasis(value as Mt5AccountBasis)}
            options={[{ value: "equity", label: copy.equity }, { value: "balance", label: copy.balance }, { value: "balanceMinusRisk", label: copy.balanceRisk }]} />
          <TradeInput label={copy.commission} value={commission} onChange={setCommission} />
          <InlineSelect label={copy.commissionType} value={commissionType} onChange={(value) => setCommissionType(value as Mt5CommissionType)}
            options={[{ value: "currency", label: mt5Account?.currency ?? copy.currency }, { value: "percent", label: copy.percent }]} />
        </div>}
        <section data-ticket-preview aria-label={copy.preview}>
          <h3>{copy.preview}</h3>
          <dl>
            <Metric label={copy.reference} value={referencePrice > 0 ? fmtPrice(referencePrice, prec) : "—"} />
            <Metric label={copy.estimatedSize} value={isMt5 && !issue ? formatPositionVolume(mt5Volume, sizingSymbolInfo) + " " + copy.mt5Lot
              : simPreview.quantity !== null && !isMt5 ? String(Number(simPreview.quantity.toPrecision(8))) + (unit ? " " + unit : "") : "—"} />
            {!isMt5 && <Metric label={copy.notional} value={ticketMoney(simPreview.notional, quoteCurrency)} />}
            <Metric label={copy.risk} value={isMt5 ? ticketMoney(canEstimateMt5 && sl.trim() ? metrics.riskAmount : null, mt5Account?.currency)
              : ticketMoney(simPreview.risk, quoteCurrency)} />
            <Metric label={copy.reward} value={isMt5 ? ticketMoney(canEstimateMt5 && sl.trim() && tp.trim() ? metrics.rewardAmount : null, mt5Account?.currency)
              : ticketMoney(simPreview.reward, quoteCurrency)} />
            <Metric label={copy.ratio} value={formatTicketRatio((isMt5
              ? canEstimateMt5 && sl.trim() && tp.trim() ? metrics.riskReward : null : simPreview.ratio) ?? 0)} />
          </dl>
          {(!sl.trim() || !isMt5) && <p data-ticket-note>{!sl.trim() ? copy.noStop : copy.estimateNote}</p>}
        </section>
        {issue && <p data-ticket-note role="status">{copy[issue]}</p>}
        {isMt5 && !issue && metrics.warnings.length > 0 && <p data-ticket-note role="status">{copy.mt5Warning}</p>}
        <button data-ticket-submit data-side={plannedSide} type="button" onClick={submit} disabled={Boolean(issue) || Boolean(pendingLive)}>
          {isMt5 && requireMt5Confirmation ? copy.review + " · " : ""}{sideLabel} · {copy[type]}
        </button>
        <footer data-ticket-footer>
          {confirmSimClose ? <>
            <button type="button" disabled={!canCloseAll} onClick={confirmClose}>{copy.confirmClose}</button>
            <button type="button" onClick={cancelClose}>{copy.cancel}</button>
          </> : <button type="button" disabled={!canCloseAll} onClick={requestCloseAll}>{isMt5 ? copy.closeSymbol : copy.closeAll}</button>}
        </footer>
      </div>
      <LiveOrderConfirmDialog payload={pendingLive} precision={prec} accountName={accountName}
        canConfirm={liveOrderValid} onCancel={cancelLive} onConfirm={confirmLive} />
    </section>
  );
}

function TradeInput({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase text-ink-faint">
        {label}
      </span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="h-9 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2.5 text-xs text-ink outline-hidden transition-colors placeholder:text-ink-faint read-only:cursor-default read-only:bg-terminal-panel-2 read-only:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/15"
      />
    </label>
  );
}

function InlineSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase text-ink-faint">
        {label}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs text-ink outline-hidden transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ticketMoney(value: number | null, currency?: string): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (currency === "USD") return fmtMoney(value);
  return fmtPrice(value, 2) + (currency ? " " + currency : "");
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
