"use client";

import { useState } from "react";
import { useAtomValue } from "jotai";
import { Activity, Copy, ShieldCheck } from "lucide-react";
import { OrderTicket } from "./OrderTicket";
import { PositionsTable } from "./PositionsTable";
import { ExecutionModeSwitch } from "./ExecutionModeSwitch";
import { ExecutionConnectionStatus } from "./ExecutionConnectionStatus";
import { PropRiskCompactStatus } from "./PropRiskGuardCard";
import { Mt5CommandLog } from "./Mt5CommandLog";
import {
  equityAtom,
  positionsAtom,
  startingEquityAtom,
} from "@/store/tradeStore";
import {
  executionModeAtom,
  mt5AccountAtom,
  mt5PositionsAtom,
} from "@/store/mt5Store";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import {
  CopyRoutingPanel,
  ExecutionAccountRail,
} from "./tradeWorkspacePanels";
import { fmtMoney } from "@/utils/format";
import { Metric, WorkspaceTabButton } from "./tradeWorkspaceRows";
import styles from "./TradeWorkspace.module.css";
import { useI18n } from "@/hooks/useI18n";
import { getTradeWorkspaceCopy } from "@/i18n/tradeWorkspaceCopy";

export { CopyRoutingPanel };

type WorkspaceTab = "positions" | "copy" | "activity";

function useWorkspaceMetrics() {
  const equity = useAtomValue(equityAtom);
  const startingEquity = useAtomValue(startingEquityAtom);
  const positions = useAtomValue(positionsAtom);
  const executionMode = useAtomValue(executionModeAtom);
  const mt5Account = useAtomValue(mt5AccountAtom);
  const mt5Positions = useAtomValue(mt5PositionsAtom);

  const openPnl =
    executionMode === "mt5"
      ? mt5Positions.reduce((sum, position) => sum + position.profit, 0)
      : positions
          .filter((position) => position.status === "open")
          .reduce((sum, position) => sum + position.unrealizedPnl, 0);
  const activeEquity =
    executionMode === "mt5" && mt5Account ? mt5Account.equity : equity;
  const accountReturn =
    executionMode === "simulator" && startingEquity > 0
      ? ((activeEquity - startingEquity) / startingEquity) * 100
      : undefined;

  return { equity: activeEquity, openPnl, accountReturn, executionMode };
}

export function TradeWorkspace() {
  const { language } = useI18n();
  const copy = getTradeWorkspaceCopy(language);
  const [tab, setTab] = useState<WorkspaceTab>("positions");
  const { equity: activeEquity, openPnl, accountReturn, executionMode } = useWorkspaceMetrics();
  const selectedExecutionAccount = useAtomValue(selectedExecutionAccountAtom);

  return (
    <main
      id="trade-workspace"
      className={styles.workspace}
      aria-label="Trade workspace"
    >
      <div className={styles.accounts}>
        <ExecutionAccountRail />
      </div>

      <section className={styles.desk}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 className={styles.title}>Trade desk</h1>
            <ExecutionModeSwitch />
          </div>
          <div className={styles.status}>
            {executionMode === "mt5" ? (
              <>
                <PropRiskCompactStatus account={selectedExecutionAccount} />
                <ExecutionConnectionStatus />
              </>
            ) : (
              <span className={styles.ready}>Simulator ready</span>
            )}
          </div>
        </header>

        <div className={styles.summary}>
          <Metric label="Equity" value={fmtMoney(activeEquity)} />
          <Metric
            label="Open P/L"
            value={fmtMoney(openPnl)}
            tone={openPnl >= 0 ? "positive" : "negative"}
          />
          {accountReturn != null && (
            <Metric
              label="Return"
              value={`${accountReturn >= 0 ? "+" : ""}${accountReturn.toFixed(2)}%`}
              tone={accountReturn >= 0 ? "positive" : "negative"}
            />
          )}
        </div>

        <div
          className={styles.tabs}
          role="tablist"
          aria-label="Trade data"
        >
          <WorkspaceTabButton
            active={tab === "positions"}
            icon={<Activity size={13} aria-hidden="true" />}
            onClick={() => setTab("positions")}
          >
            Positions
          </WorkspaceTabButton>
          <WorkspaceTabButton
            active={tab === "copy"}
            icon={<Copy size={13} aria-hidden="true" />}
            onClick={() => setTab("copy")}
          >
            {copy.copier}
          </WorkspaceTabButton>
          <WorkspaceTabButton
            active={tab === "activity"}
            icon={<ShieldCheck size={13} aria-hidden="true" />}
            onClick={() => setTab("activity")}
          >
            Activity
          </WorkspaceTabButton>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {tab === "positions" && (
            <div className={styles.positions}>
              <PositionsTable />
            </div>
          )}
          {tab === "copy" && <CopyRoutingPanel />}
          {tab === "activity" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <Mt5CommandLog variant="activity" />
            </div>
          )}
        </div>
        {tab !== "activity" && <Mt5CommandLog />}
      </section>

      <aside
        aria-label="Order ticket"
        className={styles.orderTicket}
      >
        <OrderTicket />
      </aside>
    </main>
  );
}


