"use client";

/**
 * The three self-contained panels of the trade workspace: the execution account
 * rail (drag-reorderable account list), the copy-routing panel (tabs), and the
 * one-shot copy routing editor.
 *
 * Extracted from `TradeWorkspace.tsx`. All three take no props — each reads the
 * atoms it needs — so moving them needs no state lifting and no prop threading.
 *
 * Rule for future work: no props by design. If one of these ever needs input
 * from the shell, prefer a selector atom over a prop so this property holds.
 */

export { ExecutionAccountRail } from "./panels/ExecutionAccountRail";
export { CopyRoutingPanel } from "./panels/CopyRoutingPanel";
export { OneShotCopyRoutingPanel } from "./panels/OneShotCopyRoutingPanel";
