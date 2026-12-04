"use client";

import {
  useAtom,
  useAtomValue,
  useSetAtom,
} from "jotai";
import { ExecutionAccountManagementDialog } from "@/components/trade/ExecutionAccountManagementDialog";
import { Mt5EaSetupGuide } from "@/components/trade/Mt5EaSetupGuide";
import { Mt5ManagedConnectionDialog } from "@/components/trade/Mt5ManagedConnectionDialog";
import { useExecutionPairingToken } from "@/hooks/useExecutionPairingToken";
import { useI18n } from "@/hooks/useI18n";
import { getTradeWorkspaceCopy } from "@/i18n/tradeWorkspaceCopy";
import { EXECUTION_STATUS_TRANSLATION_KEYS } from "@/i18n/localization";
import { getExecutionAccountLayout, updateExecutionAccountLayout } from "@/services/api/resources/executionApi";
import {
  executionAccountDropEdge,
  mergeExecutionAccountLayout,
  moveExecutionAccountItem,
  shouldActivateExecutionAccountDrag,
  type AccountDropEdge,
} from "@/services/execution/accountLayout";
import { eaUpgradeLabel } from "@/services/execution/eaCompatibility";
import { executionEaDistribution } from "@/services/execution/eaDistribution";
import {
  executionAccountLayoutAtom,
  executionAccountLayoutPendingAtom,
  executionAccountsAtom,
  executionConnectorCapabilitiesAtom,
  selectedExecutionAccountIdAtom,
} from "@/store/executionRegistryStore";
import { executionModeAtom, setExecutionModeAtom } from "@/store/mt5Store";
import { pushToastAtom } from "@/store/toastStore";
import { activeSimAccountAtom, equityAtom } from "@/store/tradeStore";
import { type ExecutionAccountSummary } from "@/types/execution";
import { cn } from "@/utils/cn";
import { fmtMoney } from "@/utils/format";
import {
  BookOpen,
  Check,
  Clipboard,
  Download,
  FileCheck2,
  GripVertical,
  KeyRound,
  LoaderCircle,
  Plus,
  Radio,
  Server,
  Settings2,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
} from "react";

export function ExecutionAccountRail() {
  const [showSetup, setShowSetup] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showManagedConnect, setShowManagedConnect] = useState(false);
  const [managedAccount, setManagedAccount] =
    useState<ExecutionAccountSummary | null>(null);
  const executionMode = useAtomValue(executionModeAtom);
  const simAccount = useAtomValue(activeSimAccountAtom);
  const simEquity = useAtomValue(equityAtom);
  const gatewayAccounts = useAtomValue(executionAccountsAtom);
  const connectorCapabilities = useAtomValue(
    executionConnectorCapabilitiesAtom,
  );
  const [accountLayout, setAccountLayout] = useAtom(executionAccountLayoutAtom);
  const [layoutPending, setLayoutPending] = useAtom(
    executionAccountLayoutPendingAtom,
  );
  const pushToast = useSetAtom(pushToastAtom);
  const { language, locale, t } = useI18n();
  const copy = getTradeWorkspaceCopy(language);
  const dragSession = useRef<{
    pointerId: number;
    sourceId: string;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const suppressNextAccountClickRef = useRef(false);
  const dropTargetRef = useRef<{
    id: string;
    edge: AccountDropEdge;
  } | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    edge: AccountDropEdge;
  } | null>(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const selectedGatewayId = useAtomValue(selectedExecutionAccountIdAtom);
  const selectGateway = useSetAtom(selectedExecutionAccountIdAtom);
  const setMode = useSetAtom(setExecutionModeAtom);
  const eaDistribution = executionEaDistribution();
  const {
    pairing,
    pairingFailed,
    pairingLoading,
    createPairingToken,
  } = useExecutionPairingToken();

  const simulator: ExecutionAccountSummary = {
    id: `simulator:${simAccount?.id ?? "local"}`,
    label: simAccount?.name ?? "Simulator",
    venueKind: "simulator",
    brokerCode: "simulator",
    externalAccountRef: simAccount?.id ?? "local",
    mode: "simulated",
    status: "ready",
    currency: simAccount?.currency ?? "USD",
    balance: simEquity,
    equity: simEquity,
    tradeAllowed: true,
  };
  const accounts = mergeExecutionAccountLayout(
    [simulator, ...gatewayAccounts],
    accountLayout.itemIds,
  );

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    },
    [],
  );

  const saveLayout = async (itemIds: string[]) => {
    if (layoutPending) return;
    const previous = accountLayout;
    setLayoutPending(true);
    setAccountLayout({ itemIds, revision: previous.revision });
    try {
      const saved = await updateExecutionAccountLayout(
        itemIds,
        previous.revision,
      );
      setLayoutPending(false);
      setAccountLayout(saved);
      setReorderAnnouncement(copy.saved);
    } catch {
      try {
        const latest = await getExecutionAccountLayout();
        setLayoutPending(false);
        setAccountLayout(latest);
      } catch {
        setLayoutPending(false);
        setAccountLayout(previous);
      }
      pushToast({
        title: copy.saveError,
        message:
          copy.saveErrorDetail,
        variant: "error",
      });
    }
  };

  const resolveDropTarget = (
    clientX: number,
    clientY: number,
    sourceId: string,
  ) => {
    const element = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>("[data-execution-account-id]");
    const targetId = element?.dataset.executionAccountId;
    if (!element || !targetId || targetId === sourceId) return null;
    const bounds = element.getBoundingClientRect();
    return {
      id: targetId,
      edge: executionAccountDropEdge(clientY, bounds.top, bounds.height),
    };
  };

  const finishDrag = (
    pointerId: number,
    commit: boolean,
    finalPoint?: { x: number; y: number },
  ) => {
    const session = dragSession.current;
    if (!session || session.pointerId !== pointerId) return;
    const finalTarget =
      commit && finalPoint
        ? resolveDropTarget(finalPoint.x, finalPoint.y, session.sourceId) ??
          dropTargetRef.current
        : dropTargetRef.current;
    if (commit && session.active && finalTarget) {
      const next = moveExecutionAccountItem(
        accounts.map((account) => account.id),
        session.sourceId,
        finalTarget.id,
        finalTarget.edge,
      );
      void saveLayout(next);
    }
    if (session.active) {
      suppressNextAccountClickRef.current = true;
      window.setTimeout(() => {
        suppressNextAccountClickRef.current = false;
      }, 0);
    }
    const cleanup = dragCleanupRef.current;
    dragCleanupRef.current = null;
    cleanup?.();
    dragSession.current = null;
    dropTargetRef.current = null;
    setDraggedId(null);
    setDragOffsetY(0);
    setDropTarget(null);
  };

  const startAccountDrag = (
    event: React.PointerEvent<HTMLDivElement>,
    accountId: string,
  ) => {
    if (layoutPending || event.button !== 0) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest("[data-execution-account-no-drag]")
    ) {
      return;
    }

    dragCleanupRef.current?.();
    dragSession.current = {
      pointerId: event.pointerId,
      sourceId: accountId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };

    const onPointerMove = (pointerEvent: PointerEvent) => {
      const session = dragSession.current;
      if (!session || session.pointerId !== pointerEvent.pointerId) return;
      if (
        !session.active &&
        !shouldActivateExecutionAccountDrag(
          session.startX,
          session.startY,
          pointerEvent.clientX,
          pointerEvent.clientY,
        )
      ) {
        return;
      }
      if (!session.active) {
        session.active = true;
        setDraggedId(session.sourceId);
      }
      pointerEvent.preventDefault();
      setDragOffsetY(pointerEvent.clientY - session.startY);
      const nextTarget = resolveDropTarget(
        pointerEvent.clientX,
        pointerEvent.clientY,
        session.sourceId,
      );
      dropTargetRef.current = nextTarget;
      setDropTarget(nextTarget);
    };
    const onPointerUp = (pointerEvent: PointerEvent) => {
      finishDrag(pointerEvent.pointerId, true, {
        x: pointerEvent.clientX,
        y: pointerEvent.clientY,
      });
    };
    const onPointerCancel = (pointerEvent: PointerEvent) => {
      finishDrag(pointerEvent.pointerId, false);
    };
    const onWindowBlur = () => {
      const session = dragSession.current;
      if (session) finishDrag(session.pointerId, false);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", onWindowBlur);
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onWindowBlur);
  };

  const keyboardMove = (accountId: string, direction: -1 | 1) => {
    if (layoutPending) return;
    const itemIds = accounts.map((account) => account.id);
    const index = itemIds.indexOf(accountId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= itemIds.length) return;
    const next = moveExecutionAccountItem(
      itemIds,
      accountId,
      itemIds[targetIndex],
      direction < 0 ? "before" : "after",
    );
    const account = accounts[index];
    setReorderAnnouncement(
      copy.moved(account.venueKind === "simulator" && account.label === "Simulator" ? copy.simulator : account.label, direction < 0),
    );
    void saveLayout(next);
  };

  const select = (account: ExecutionAccountSummary) => {
    if (account.venueKind === "simulator") {
      setMode("simulator");
      return;
    }
    selectGateway(account.id);
    if (account.venueKind === "metatrader5") setMode("mt5");
  };

  return (
    <aside className="surface-panel flex min-h-0 flex-col overflow-hidden">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-terminal-border px-3">
        <div>
          <div className="text-xs font-bold text-ink">Accounts</div>
          <div className="text-xs text-ink-faint">
            {copy.targets(accounts.length)}
            {layoutPending && copy.syncing}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowSetup((current) => !current)}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-terminal-border-strong px-2 text-xs font-semibold text-ink-muted transition-colors hover:border-brand/45 hover:text-brand focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/60"
        >
          <Plus size={12} aria-hidden="true" />
          {t("execution.add.button")}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {reorderAnnouncement}
      </span>
      {showSetup && (
        <div className="mx-2 mt-2 rounded-xl border border-brand/25 bg-brand/5 p-3 text-xs leading-4 text-ink-muted">
          <strong className="block text-xs text-ink">
            {t("execution.add.title")}
          </strong>
          <span className="mt-1 block">
            {connectorCapabilities.mt5Managed
              ? t("execution.add.managedDescription")
              : t("execution.add.eaDescription")}
          </span>
          <button
            type="button"
            data-managed-mt5-entry="desktop"
            disabled={!connectorCapabilities.mt5Managed}
            onClick={() => {
              setShowSetup(false);
              setShowManagedConnect(true);
            }}
            className="mt-2 flex w-full items-start gap-2 rounded-xl border border-bull/30 bg-bull/5 p-2.5 text-left transition-colors hover:border-bull/50 hover:bg-bull/10 focus-ring disabled:cursor-default disabled:border-terminal-border disabled:bg-terminal-hover/40 disabled:opacity-70"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bull/10 text-bull">
              <Server size={16} aria-hidden="true" />
            </span>
            <span>
              <strong className="block text-xs text-ink">
                {t("execution.add.backend.title")}
              </strong>
              <span className="mt-0.5 block text-xs leading-4 text-ink-muted">
                {connectorCapabilities.mt5Managed
                  ? t("execution.add.backend.description")
                  : t("execution.add.backend.unavailable")}
              </span>
            </span>
          </button>
          {connectorCapabilities.mt5Managed && (
            <span className="mt-3 block font-semibold text-ink">
              {t("execution.add.eaAlternative")}
            </span>
          )}
          <div className="mt-2 overflow-hidden rounded-lg border border-brand/25 bg-terminal-bg">
            <div className="flex items-center gap-2 p-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Download size={15} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-xs text-ink">
                  MarketLensExecutionEA.ex5
                </strong>
                <span className="block text-xs text-ink-faint">
                  {t("execution.add.eaVersion", {
                    version: eaDistribution.releaseVersion,
                  })}
                </span>
              </span>
            </div>
            <a
              href={eaDistribution.downloadUrl}
              download="MarketLensExecutionEA.ex5"
              className="mx-2 mb-2 flex h-8 items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-1 focus-visible:ring-offset-terminal-bg"
            >
              <Download size={12} aria-hidden="true" />
              {t("execution.add.downloadEa")}
            </a>
            <div className="flex items-center justify-between gap-2 border-t border-terminal-border px-2 py-1.5 text-xs text-ink-faint">
              <span>{t("execution.add.compiledRelease")}</span>
              <a
                href={eaDistribution.checksumUrl}
                download="MarketLensExecutionEA.sha256.txt"
                className="inline-flex items-center gap-1 font-semibold text-brand hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                <FileCheck2 size={10} aria-hidden="true" />
                SHA-256
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-brand/30 bg-brand/5 px-2.5 text-xs font-semibold text-brand transition-colors hover:border-brand/50 hover:bg-brand/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/60"
          >
            <BookOpen size={12} aria-hidden="true" />
            {t("execution.add.installGuide")}
          </button>
          <div className="mt-2 rounded-lg border border-terminal-border bg-terminal-bg p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                {t("execution.add.gatewayUrl")}
              </span>
              <button
                type="button"
                className="rounded-sm p-1 text-brand hover:bg-brand/10"
                aria-label={t("execution.add.copyGatewayUrl")}
                onClick={() =>
                  void navigator.clipboard.writeText(eaDistribution.gatewayUrl)
                }
              >
                <Clipboard size={12} />
              </button>
            </div>
            <code className="mt-1 block break-all select-all text-xs text-brand">
              {eaDistribution.gatewayUrl}
            </code>
          </div>
          {pairing ? (
            <div className="mt-2 rounded-lg border border-bull/25 bg-bull/5 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-bull">
                  {t("execution.add.pairingExpires", {
                    time: new Date(pairing.expiresAtMs).toLocaleTimeString(
                      locale,
                    ),
                  })}
                </span>
                <button
                  type="button"
                  className="rounded-sm p-1 text-bull hover:bg-bull/10"
                  aria-label={t("execution.manage.pairing.copy")}
                  onClick={() => void navigator.clipboard.writeText(pairing.token)}
                >
                  <Clipboard size={12} />
                </button>
              </div>
              <code className="mt-1 block break-all select-all text-xs text-ink">
                {pairing.token}
              </code>
              <button
                type="button"
                disabled={pairingLoading}
                onClick={() => void createPairingToken()}
                className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-lg border border-bull/30 px-2 text-xs font-semibold text-bull transition-colors hover:bg-bull/10 disabled:opacity-60 focus-ring"
              >
                {pairingLoading ? (
                  <LoaderCircle size={11} className="animate-spin" />
                ) : (
                  <KeyRound size={11} />
                )}
                {t("execution.add.pairingRegenerate")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={pairingLoading}
              onClick={() => void createPairingToken()}
              className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {pairingLoading && (
                <LoaderCircle size={12} className="animate-spin" />
              )}
              {t("execution.add.pairingGenerate")}
            </button>
          )}
          {pairingFailed && (
            <span className="mt-2 block text-xs text-bear">
              {t("execution.add.pairingError")}
            </span>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
        {accounts.map((account) => {
          const active =
            account.venueKind === "simulator"
              ? executionMode === "simulator"
              : executionMode === "mt5" && account.id === selectedGatewayId;
          const dragging = draggedId === account.id;
          return (
            <div
              key={account.id}
              data-execution-account-id={account.id}
              onPointerDown={(event) => startAccountDrag(event, account.id)}
              style={
                dragging
                  ? {
                      transform: `translate3d(0, ${dragOffsetY}px, 0)`,
                    }
                  : undefined
              }
              className={cn(
                "relative w-full select-none rounded-xl border transition-[border-color,background-color,opacity,transform]",
                active
                  ? "border-brand/50 bg-brand/10"
                  : "border-terminal-border bg-terminal-panel-2/45 hover:border-terminal-border-strong hover:bg-terminal-hover",
                dragging &&
                  "pointer-events-none z-30 cursor-grabbing border-brand/70 bg-terminal-panel shadow-[0_14px_32px_rgb(0_0_0/0.42),0_0_0_1px_rgb(var(--accent-rgb)/0.28)] transition-none",
                dropTarget?.id === account.id &&
                  dropTarget.edge === "before" &&
                  "before:absolute before:-top-1 before:left-2 before:right-2 before:z-10 before:h-0.5 before:rounded-full before:bg-brand",
                dropTarget?.id === account.id &&
                  dropTarget.edge === "after" &&
                  "after:absolute after:-bottom-1 after:left-2 after:right-2 after:z-10 after:h-0.5 after:rounded-full after:bg-brand",
              )}
            >
              <button
                type="button"
                disabled={layoutPending}
                aria-label={copy.reorder(account.venueKind === "simulator" && account.label === "Simulator" ? copy.simulator : account.label)}
                title={copy.reorderHint}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  keyboardMove(account.id, event.key === "ArrowUp" ? -1 : 1);
                }}
                className="absolute left-1 top-1/2 z-10 flex h-8 w-6 -translate-y-1/2 touch-none cursor-grab items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-terminal-hover hover:text-ink active:cursor-grabbing disabled:cursor-wait disabled:opacity-40 focus-ring"
              >
                <GripVertical size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (suppressNextAccountClickRef.current) return;
                  select(account);
                }}
                aria-pressed={active}
                className={cn(
                  "w-full py-3 pl-8 pr-3 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60",
                  account.venueKind !== "simulator" && "pr-10",
                )}
              >
                <span className="flex items-start gap-2.5">
                <span
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                    account.venueKind === "simulator"
                      ? "bg-brand/15 text-brand"
                      : account.status === "ready"
                        ? "bg-bull/15 text-bull"
                        : "bg-terminal-hover text-ink-faint",
                  )}
                >
                  {account.venueKind === "simulator" ? (
                    <Radio size={14} />
                  ) : (
                    <Server size={14} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <strong className="min-w-0 break-words text-xs text-ink">
                      {account.venueKind === "simulator" && account.label === "Simulator" ? copy.simulator : account.label}
                    </strong>
                    {active && <Check size={12} className="shrink-0 text-brand" />}
                  </span>
                  <span className="mt-0.5 block break-words text-xs uppercase tracking-wide text-ink-faint">
                    {account.venueKind === "simulator" ? `${copy.simulator} · ${copy.simulated}` : `${account.brokerCode} · ${account.mode}`}
                  </span>
                  {account.statusReason === "ea_update_required" && (
                    <span className="mt-1 block text-xs font-semibold text-bear">
                      {eaUpgradeLabel(account)}
                    </span>
                  )}
                  <span className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words text-xs text-ink-faint">
                      {account.venueKind === "simulator" && !account.server && account.externalAccountRef === "local" ? copy.local : account.server ?? account.externalAccountRef} ·{" "}
                      {t(EXECUTION_STATUS_TRANSLATION_KEYS[account.status])}
                    </span>
                    <span className="tabular text-xs font-semibold text-ink">
                      {account.equity != null ? fmtMoney(account.equity) : "--"}
                    </span>
                  </span>
                </span>
                </span>
              </button>
              {account.venueKind !== "simulator" && (
                <button
                  type="button"
                  onClick={() => setManagedAccount(account)}
                  data-execution-account-no-drag
                  aria-label={copy.manage(account.label)}
                  title={copy.manage(account.label)}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-terminal-hover hover:text-ink focus-ring"
                >
                  <Settings2 size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="shrink-0 border-t border-terminal-border p-3 text-xs leading-4 text-ink-faint">
        {connectorCapabilities.mt5Managed
          ? t("execution.add.footer.managed")
          : t("execution.add.footer.ea")}
      </div>
      <Mt5ManagedConnectionDialog
        open={showManagedConnect}
        onClose={() => setShowManagedConnect(false)}
      />
      <Mt5EaSetupGuide
        open={showGuide}
        onClose={() => setShowGuide(false)}
        downloadUrl={eaDistribution.downloadUrl}
        checksumUrl={eaDistribution.checksumUrl}
        gatewayUrl={eaDistribution.gatewayUrl}
        webRequestOrigin={eaDistribution.webRequestOrigin}
        pairing={pairing}
        pairingLoading={pairingLoading}
        pairingFailed={pairingFailed}
        onGeneratePairingToken={createPairingToken}
      />
      <ExecutionAccountManagementDialog
        account={managedAccount}
        pairing={pairing}
        pairingFailed={pairingFailed}
        pairingLoading={pairingLoading}
        onClose={() => setManagedAccount(null)}
        onGeneratePairingToken={createPairingToken}
      />
    </aside>
  );
}

