"use client";

import { useEffect, useRef, useState } from "react";
import { type OrderPrefillState } from "@/store/tradeStore";
import { type Mt5AccountBasis, type Mt5CommissionType } from "@/services/positionLotSizing";
import { type TicketLotMode } from "./tradeTicketMath";
import { fmtPrice } from "@/utils/format";
import { on } from "@/utils/bus";
import type { OrderPrefill, OrderType, Side } from "@/types";
import type { ExecutionMode } from "@/types/mt5";
import { getExecutionPropRisk } from "@/services/api/resources/executionApi";
import {
  defaultOrderRiskPercent, PROP_ACCOUNT_DEFAULT_RISK_PERCENT,
  STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT,
} from "@/services/execution/orderRiskDefaults";

function formatRiskPercent(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

function useDraftRisk(executionMode: ExecutionMode, accountId: string | undefined) {
  const initialDefaultRisk =
    executionMode === "mt5"
      ? PROP_ACCOUNT_DEFAULT_RISK_PERCENT
      : STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT;

  const [risk, setRisk] = useState(() => formatRiskPercent(initialDefaultRisk));
  const riskSourceRef = useRef<"default" | "explicit">("default");
  const activeDefaultRiskRef = useRef(initialDefaultRisk);
  const [riskUnit, setRiskUnit] = useState<"%" | "amount">("%");
  useEffect(() => {
    let active = true;
    const failSafeDefault =
      executionMode === "mt5"
        ? PROP_ACCOUNT_DEFAULT_RISK_PERCENT
        : STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT;

    riskSourceRef.current = "default";
    activeDefaultRiskRef.current = failSafeDefault;
    setRiskUnit("%");
    setRisk(formatRiskPercent(failSafeDefault));
    if (executionMode !== "mt5" || !accountId) {
      return () => {
        active = false;
      };
    }

    const refreshAccountDefault = () => {
      void getExecutionPropRisk(accountId)
        .then((guard) => {
          if (!active) return;
          const nextDefault = defaultOrderRiskPercent(Boolean(guard.assignment));
          activeDefaultRiskRef.current = nextDefault;
          if (riskSourceRef.current === "default") {
            setRisk(formatRiskPercent(nextDefault));
          }
        })
        .catch(() => {
          // Unknown classification remains on the conservative 0.1% default.
        });
    };
    refreshAccountDefault();
    const timer = window.setInterval(refreshAccountDefault, 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [executionMode, accountId]);

  return { risk, setRisk, riskSourceRef, activeDefaultRiskRef, riskUnit, setRiskUnit };
}

export function useOrderTicketDraft({ executionMode, accountId, prec, orderPrefill }: {
  executionMode: ExecutionMode;
  accountId?: string;
  prec: number;
  orderPrefill: OrderPrefillState | null;
}) {
  const { risk, setRisk, riskSourceRef, activeDefaultRiskRef, riskUnit, setRiskUnit } =
    useDraftRisk(executionMode, accountId);
  const [type, setType] = useState<OrderType>("market");
  const [entry, setEntry] = useState("");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const [accountBasis, setAccountBasis] = useState<Mt5AccountBasis>("equity");
  const [commission, setCommission] = useState("");
  const [commissionType, setCommissionType] =
    useState<Mt5CommissionType>("currency");
  const [plannedSide, setPlannedSide] = useState<Side>("long");
  const [sizeMode, setSizeMode] = useState<TicketLotMode>("manual");
  const [quantity, setQuantity] = useState("");
  const [sourceDrawingId, setSourceDrawingId] = useState<string | null>(null);
  const [mt5Lot, setMt5Lot] = useState("");
  const [mt5LotMode, setMt5LotMode] = useState<TicketLotMode>("auto");
  // Side shortcuts change only the draft, never submit it.
  useEffect(() => {
    const offB = on("trade:buy", () => setPlannedSide("long"));
    const offS = on("trade:sell", () => setPlannedSide("short"));
    return () => {
      offB();
      offS();
    };
  }, []);

  const formatTicketNumber = (value: number) => fmtPrice(value, prec);
  const applyPrefill = (prefill: OrderPrefill) => {
    if (prefill.side) setPlannedSide(prefill.side);
    setSourceDrawingId(
      prefill.source === "position-drawing" ? prefill.drawingId ?? null : null,
    );
    if (prefill.type) setType(prefill.type);
    if (prefill.price != null) setEntry(formatTicketNumber(prefill.price));
    if (prefill.stopLoss != null) setSl(formatTicketNumber(prefill.stopLoss));
    if (prefill.takeProfit != null) setTp(formatTicketNumber(prefill.takeProfit));
    if (prefill.riskPct != null) {
      setRiskUnit("%");
      riskSourceRef.current = prefill.riskPctIsDefault
        ? "default"
        : "explicit";
      setRisk(
        formatRiskPercent(
          prefill.riskPctIsDefault
            ? activeDefaultRiskRef.current
            : prefill.riskPct,
        ),
      );
    }
    if (prefill.quantity != null && Number.isFinite(prefill.quantity)) {
      setSizeMode("manual");
      setQuantity(String(prefill.quantity));
      setMt5LotMode("manual");
      setMt5Lot(String(prefill.quantity));
    } else if (prefill.source === "position-drawing") {
      setSizeMode("auto");
      setQuantity("");
      setMt5LotMode("auto");
      setMt5Lot("");
    }
  };
  // Pre-fill the ticket from persistent atoms. This path also works when the
  // Trade tab was not mounted yet; the producer can switch to the Trade tab
  // after setting the atom and the newly mounted ticket still receives data.
  useEffect(() => {
    if (orderPrefill) applyPrefill(orderPrefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderPrefill?.version]);

  // Backward-compatible event-bus prefill for older chart/menu callers.
  useEffect(() => {
    const off = on("trade:prefill", (detail) => {
      applyPrefill(detail as OrderPrefill);
    });
    return off;
  });

  return {
    type, setType, entry, setEntry, sl, setSl, tp, setTp, risk,
    setRisk: (value: string) => { riskSourceRef.current = "explicit"; setRisk(value); },
    riskUnit, setRiskUnit: (value: "%" | "amount") => { riskSourceRef.current = "explicit"; setRiskUnit(value); },
    accountBasis, setAccountBasis, commission, setCommission, commissionType, setCommissionType,
    plannedSide, setPlannedSide, sizeMode, setSizeMode, quantity, setQuantity,
    sourceDrawingId, mt5Lot, setMt5Lot, mt5LotMode, setMt5LotMode,
  };
}
