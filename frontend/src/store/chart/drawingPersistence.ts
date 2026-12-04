"use client";

import type { Candle, Drawing, DrawingTemplate, DrawingTool } from "@/types";
import type { Mt5SymbolInfo } from "@/types/mt5";
import { localStore } from "@/services/storage";
import {
  decodeDrawingList,
  encodeDrawing,
  encodeDrawingList,
  type DrawingDecodeIssue,
} from "@/components/chart/drawing/persistence/drawingCodec";
import { DrawingSyncQueue, upsertKey } from "@/components/chart/drawing/persistence/DrawingSyncQueue";
import {
  EMPTY_OUTBOX_SNAPSHOT,
  claimOrphanOutboxes,
  getDrawingOutboxTabId,
  migrateLegacyDrawingOutbox,
  persistDrawingOutbox,
  readDrawingOutbox,
  releaseClaimedOrphanOutboxes,
} from "@/components/chart/drawing/persistence/outboxStorage";
import { DrawingLoadGuard } from "@/components/chart/drawing/persistence/DrawingLoadGuard";
import { rebaseDrawingBatchForLastWriteWins } from "@/components/chart/drawing/persistence/drawingConflictPolicy";
import { drawingPersistenceMetrics } from "@/components/chart/drawing/persistence/drawingPersistenceMetrics";
import {
  listDrawings,
  syncDrawingsBatch,
  type BackendDrawing,
  type BackendDrawingTemplate,
  type BackendDrawingWrite,
} from "@/services/api/resources/drawingsApi";
import { ApiError } from "@/services/api/errors";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { getDefaultMt5SymbolInfo } from "@/services/mt5/symbolMapping";
import { buildOrderPrefillFromPositionDrawing } from "@/components/chart/drawing/tools/positionTradePrefill";
import {
  mergeDrawingSyncRegistry,
  selectDrawingsForSyncContext,
  type DrawingSyncContext,
} from "@/components/chart/drawing/persistence/drawingSyncScope";
import { CHART_TIME_ZONE_STORAGE_KEY } from "@/components/chart/chartTimeNavigation";
import { getDrawingToolPositionSide } from "@/types/drawingToolManifest";
import { backendSessionAtom } from "../authStore";
import { orderPrefillAtom, setOrderPrefillAtom } from "../tradeStore";
import { mt5SymbolInfoAtom } from "../mt5Store";
import { logAtom } from "../uiStore";
import {
  candlesAtom,
  drawingsAtom,
  selectedDrawingIdAtom,
  symbolAtom,
} from "./chartAtoms";
import {
  CURRENT_SYMBOL_KEY,
  CURRENT_SYMBOL_PENDING_KEY,
  DRAWINGS_KEY_PREFIX,
  DRAWING_SYNC_MODE_KEY,
  DRAWING_SYNC_MODE_VERSION_KEY,
  DRAWING_TOOL_PREFERENCES_KEY,
  PINE_SCRIPTS_KEY,
  TEMPLATES_KEY,
  apiMessage,
  drawingsKey,
  syncContext,
  type AtomGet,
  type AtomSet,
} from "./chartKernel";

/**
 * The drawing domain's data layer: local registry codec, per-symbol storage,
 * backend reconciliation, and the outbox-backed sync queue.
 *
 * Split out of `chartStore.ts` so the drawing *logic* (adding, moving,
 * selecting drawings) can be read without wading through persistence plumbing —
 * and so it can be tested without a jotai store for the pure parts.
 *
 * Rule for future work: no atoms here. This layer is allowed to read/write
 * localStorage and call APIs, but it must not own state.
 */

export function isPositionDrawing(drawing: Drawing | null | undefined): drawing is Drawing {
  return !!drawing && getDrawingToolPositionSide(drawing.tool) !== undefined;
}

export function touchesPositionTradePlan(patch: Partial<Drawing>) {
  return (
    patch.points !== undefined ||
    patch.riskValue !== undefined ||
    patch.riskUnit !== undefined
  );
}

export function syncPositionDrawingPrefill(
  get: AtomGet,
  set: AtomSet,
  id: string,
  patch: Partial<Drawing>,
  drawing: Drawing | null | undefined,
) {
  if (!isPositionDrawing(drawing) || !touchesPositionTradePlan(patch)) return;

  const activePrefill = get(orderPrefillAtom);
  const isSelected = get(selectedDrawingIdAtom) === id;
  const isActiveTicketSource =
    activePrefill?.source === "position-drawing" &&
    activePrefill.drawingId === id;
  if (!isSelected && !isActiveTicketSource) return;

  const symbol = get(symbolAtom);
  const prefill = buildOrderPrefillFromPositionDrawing(
    drawing,
    latestMarketPrice(get(candlesAtom)),
    {
      symbolInfo: positionLotSymbolInfo(
        symbol,
        get(mt5SymbolInfoAtom)[symbol],
      ),
    },
  );
  if (prefill) set(setOrderPrefillAtom, prefill);
}

export function latestMarketPrice(candles: Candle[]) {
  return candles[candles.length - 1]?.close ?? null;
}

export function positionLotSymbolInfo(
  symbol: string,
  bridgeInfo: Mt5SymbolInfo | undefined,
): Mt5SymbolInfo {
  if (bridgeInfo) return bridgeInfo;
  const fallback = getDefaultMt5SymbolInfo(symbol);
  const marketTickSize = getMarketSymbol(symbol)?.tickSize;
  return marketTickSize ? { ...fallback, tickSize: marketTickSize } : fallback;
}

export function readDrawingRegistry(symbol: string): Drawing[] {
  return decodeDrawingList(localStore.get<unknown>(drawingsKey(symbol), [])).drawings;
}

export function persistDrawingRegistry(symbol: string, registry: Drawing[]) {
  localStore.set(drawingsKey(symbol), encodeDrawingList(registry));
}

export function persistLocalDrawings(get: AtomGet, symbol: string, drawings: Drawing[]) {
  const registry = mergeDrawingSyncRegistry(
    readDrawingRegistry(symbol),
    drawings,
    syncContext(get, symbol),
  );
  persistDrawingRegistry(symbol, registry);
}

export function quarantineKey(symbol: string) {
  return `drawingQuarantine:${symbol}`;
}

export function decodeDrawingsAtBoundary(
  symbol: string,
  value: unknown,
  source: "local" | "backend" | "layout",
): Drawing[] {
  const decoded = decodeDrawingList(value);
  if (decoded.quarantined.length > 0) {
    drawingPersistenceMetrics.add("decodeFailures", decoded.quarantined.length);
    drawingPersistenceMetrics.add("quarantined", decoded.quarantined.length);
    localStore.set(quarantineKey(symbol), decoded.quarantined);
    for (const { issue } of decoded.quarantined) {
      // Metadata only: never log user coordinates, text, or styles.
      console.warn("[drawing-decode]", {
        source,
        symbol,
        code: issue.code,
        tool: issue.tool,
        schemaVersion: issue.schemaVersion,
      } satisfies { source: string; symbol: string } & Partial<DrawingDecodeIssue>);
    }
  }
  drawingPersistenceMetrics.add("migrated", decoded.migrated);
  if (decoded.migrated > 0) persistDrawingRegistry(symbol, decoded.drawings);
  return decoded.drawings;
}

export function clearLocalChartWorkspace() {
  localStore.remove("indicators");
  localStore.remove(PINE_SCRIPTS_KEY);
  localStore.remove(TEMPLATES_KEY);
  localStore.remove(DRAWING_SYNC_MODE_KEY);
  localStore.remove(DRAWING_SYNC_MODE_VERSION_KEY);
  localStore.remove(DRAWING_TOOL_PREFERENCES_KEY);
  localStore.remove(CHART_TIME_ZONE_STORAGE_KEY);
  localStore.remove(CURRENT_SYMBOL_KEY);
  localStore.remove(CURRENT_SYMBOL_PENDING_KEY);
  if (typeof window === "undefined") return;
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith("drawings:")) {
      window.localStorage.removeItem(key);
    }
  }
}

export function backendDrawingToLocal(row: BackendDrawing): unknown {
  return {
    ...row.payload,
    id: row.clientId || row.payload.id || row.id,
    tool: row.payload.tool || (row.toolType as DrawingTool),
    locked: row.locked,
    visible: !row.hidden,
    serverRevision: row.revision,
    clientRevision: row.clientRevision ?? row.payload.clientRevision ?? 0,
  };
}

export function localDrawingToBackend(symbol: string, drawing: Drawing): BackendDrawingWrite {
  return {
    symbol,
    toolType: drawing.tool,
    payload: encodeDrawing(drawing),
    locked: drawing.locked === true,
    hidden: drawing.visible === false,
    clientId: drawing.id,
    clientRevision: drawing.clientRevision ?? 0,
    expectedRevision: drawing.serverRevision,
  };
}

export function backendTemplateToLocal(row: BackendDrawingTemplate): DrawingTemplate {
  return {
    ...row.style,
    id: row.id,
    name: row.name,
    family: row.family,
    color: row.style.color || "#2962ff",
  };
}

export function localTemplateToBackend(
  template: DrawingTemplate,
): { name: string; family: DrawingTemplate["family"]; style: Partial<DrawingTemplate> } {
  const { id: _id, name, family, ...style } = template;
  return { name, family, style };
}

export function acknowledgeDrawingBatch(rows: BackendDrawing[]) {
  const context = drawingQueueContext;
  if (!context || rows.length === 0) return;
  const activeSymbol = context.get(symbolAtom);
  const byID = new Map(rows.map((row) => [row.clientId || row.payload.id, row]));
  const current = context.get(drawingsAtom);
  let changed = false;
  const next = current.map((drawing) => {
    const row = byID.get(drawing.id);
    if (!row || drawing.serverRevision === row.revision) return drawing;
    changed = true;
    return { ...drawing, serverRevision: row.revision };
  });
  if (changed) {
    context.set(drawingsAtom, next);
    persistLocalDrawings(context.get, activeSymbol, next);
  }
}

export async function syncDrawingBatchWithConflictResolution(
  request: Parameters<typeof syncDrawingsBatch>[0],
) {
  try {
    return await syncDrawingsBatch(request);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const symbols = new Set<string>();
    request.upserts.forEach((item) => symbols.add(item.symbol));
    request.deletes.forEach((item) => item.symbol && symbols.add(item.symbol));
    const remote = (
      await Promise.all([...symbols].map((symbol) => listDrawings(symbol)))
    ).flat();
    console.warn("[drawing-conflict]", {
      policy: "last-write-wins",
      objects: request.upserts.length + request.deletes.length,
    });
    drawingPersistenceMetrics.add("conflicts");
    return syncDrawingsBatch(rebaseDrawingBatchForLastWriteWins(request, remote));
  }
}

export function ensureDrawingOutboxHydrated() {
  if (drawingOutboxHydrated) return;
  drawingOutboxHydrated = true;
  const tabId = getDrawingOutboxTabId();
  if (!tabId) return;

  // Order matters: fold the legacy single-key outbox in first, so its entries
  // belong to this tab and are not mistaken for another tab's orphan.
  migrateLegacyDrawingOutbox();

  const own = readDrawingOutbox(tabId) ?? EMPTY_OUTBOX_SNAPSHOT;
  // Claim outboxes left behind by tabs that closed without flushing. The claim
  // only merges in memory; the source keys are released after the work has
  // actually been sent, so a crash in between still leaves a copy on disk.
  const merged = claimOrphanOutboxes(tabId, own);
  drawingSyncQueue.hydrate(merged);
}

let registryCrossTabSyncInstalled = false;

/**
 * Applies drawing registry changes written by another tab.
 *
 * Additions only. A drawing present in memory but missing on disk is left
 * alone: from a local snapshot "another tab deleted it" and "this tab created
 * it after that snapshot was written" look identical, and guessing wrong would
 * drop a line the user just drew. Telling the two apart needs per-drawing
 * provenance — the next step of RACE-001 — and until then only the safe half
 * is implemented here.
 *
 * Watches the registry key rather than the outbox: an outbox is private to one
 * tab, while the registry is the shared view every tab reads.
 */
/**
 * Ids this tab has queued for upload but has not necessarily persisted yet.
 *
 * The cross-tab listener needs this as a safety fence. A drawing that is missing
 * from the shared registry looks identical in two very different situations:
 *
 * - another tab deleted it, so this tab should drop it too;
 * - this tab just drew it and the registry write has not landed yet, so dropping
 *   it would destroy the user's work.
 *
 * The outbox is per-tab, so "still queued here" distinguishes the second case.
 */
function pendingUploadIds(): Set<string> {
  const tabId = getDrawingOutboxTabId();
  if (!tabId) return new Set();
  const snapshot = readDrawingOutbox(tabId);
  if (!snapshot) return new Set();
  return new Set(snapshot.upserts.map(upsertKey));
}

export function installDrawingRegistryCrossTabSync() {
  if (registryCrossTabSyncInstalled || typeof window === "undefined") return;
  registryCrossTabSyncInstalled = true;
  window.addEventListener("storage", (event) => {
    if (!event.key || !event.key.startsWith(DRAWINGS_KEY_PREFIX)) return;
    const context = drawingQueueContext;
    // Without a bound store there is no in-memory state worth reconciling;
    // the next load reads the registry anyway.
    if (!context) return;
    const symbol = event.key.slice(DRAWINGS_KEY_PREFIX.length);
    if (symbol !== context.get(symbolAtom)) return;
    // Injecting rows while a drawing is selected can remount the selection and
    // drop an in-progress drag. Cross-tab sync is not urgent, so it waits for
    // the edit to finish and the next event picks the change up.
    if (context.get(selectedDrawingIdAtom)) return;
    const disk = readDrawingRegistry(symbol);
    const memory = context.get(drawingsAtom);
    const diskIds = new Set(disk.map((drawing) => drawing.id));
    const memoryIds = new Set(memory.map((drawing) => drawing.id));
    // Two-way reconciliation: add what another tab created, drop what it deleted.
    // Deletions are fenced by `pendingUploadIds()` — a drawing this tab drew but
    // has not written yet is absent from the registry through no fault of its own.
    const added = disk.filter((drawing) => !memoryIds.has(drawing.id));
    const pending = pendingUploadIds();
    const removedIds = new Set(
      memory
        .filter(
          (drawing) => !diskIds.has(drawing.id) && !pending.has(drawing.id),
        )
        .map((drawing) => drawing.id),
    );
    if (added.length === 0 && removedIds.size === 0) return;
    const kept =
      removedIds.size === 0
        ? memory
        : memory.filter((drawing) => !removedIds.has(drawing.id));
    context.set(drawingsAtom, added.length === 0 ? kept : [...kept, ...added]);
  });
}

// Installed at module load: the listener has to exist before the user's first
// edit, and it no-ops until a store is bound.
if (typeof window !== "undefined") {
  installDrawingRegistryCrossTabSync();
}

export function queueDrawingUpsert(get: AtomGet, set: AtomSet, symbol: string, drawing: Drawing) {
  drawingQueueContext = { get, set };
  ensureDrawingOutboxHydrated();
  const write = localDrawingToBackend(symbol, drawing);
  drawingSyncQueue.enqueueUpsert(write);
}

export function queueDrawingDelete(get: AtomGet, set: AtomSet, symbol: string, drawing: Drawing) {
  drawingQueueContext = { get, set };
  ensureDrawingOutboxHydrated();
  drawingSyncQueue.enqueueDelete({
    clientId: drawing.id,
    symbol,
    expectedRevision: drawing.serverRevision,
  });
}

export function getCachedDrawingsForContext(
  context: DrawingSyncContext,
): Drawing[] {
  return selectDrawingsForSyncContext(readDrawingRegistry(context.symbol), context);
}

export const drawingLoadGuard = new DrawingLoadGuard();

export let drawingQueueContext: { get: AtomGet; set: AtomSet } | null = null;

/**
 * Binds the queue to the live store. Importers cannot assign an imported `let`,
 * so writes go through this setter — the queue re-reads the binding on each send.
 */
export function bindDrawingQueueContext(context: { get: AtomGet; set: AtomSet }) {
  drawingQueueContext = context;
}

export let drawingOutboxHydrated = false;

export const drawingSyncQueue = new DrawingSyncQueue({
  send: syncDrawingBatchWithConflictResolution,
  canSend: () => !!drawingQueueContext?.get(backendSessionAtom),
  // Persist to this tab's own key so another tab can never overwrite the
  // writes queued here. Without a tab id (SSR) there is nothing to persist.
  persist: (snapshot) => {
    const tabId = getDrawingOutboxTabId();
    if (!tabId) return;
    persistDrawingOutbox(tabId, snapshot);
  },
  // Release the keys claimed from other tabs only once this queue is empty:
  // until then they are the last copy of work that has not been sent yet.
  onSuccess: (response) => {
    acknowledgeDrawingBatch(response.upserted);
    if (drawingSyncQueue.size === 0) releaseClaimedOrphanOutboxes();
  },
  onError: (error, retryAttempt) => {
    drawingPersistenceMetrics.add("retries");
    drawingQueueContext?.set(
      logAtom,
      "error",
      `Drawing sync failed (retry ${retryAttempt}): ${apiMessage(error)}`,
    );
  },
});
