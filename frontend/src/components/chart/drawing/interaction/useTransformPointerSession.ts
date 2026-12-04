"use client";

import { drawingHitCursor } from "../renderer/controlPoints";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { getDefaultStore } from "jotai";
import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { TransformSession } from "./TransformSession";
import { EraseSession } from "./EraseSession";
import { SelectionSession } from "./SelectionSession";
import { constrainMovePointerToAxis } from "./transformConstraints";
import { hitTest, type HitResult } from "../hittest/HitTestEngine";
import { DeleteDrawingCommand, type Command } from "../history/CommandManager";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { constrainGannResize } from "../tools/plugins/gannGeometry";
import { constrainPointTo45Degrees } from "../tools/plugins/lineGeometry";
import {
  coalescedPointerSamples,
  isOverCanvas,
  isOverDrawingUI,
  latestPointerSample,
  withPointerPressure,
} from "./pointerUtils";
import type { Drawing, DrawingTool, Point } from "@/types";
import type { DrawingMoveChange } from "../history/CommandManager";
import type { GannConfig } from "@/types/gann";
import type { Machine } from "./machine";
import { drawingChartIdAtom, drawingLayoutIdAtom } from "@/store/chart/chartAtoms";
import {
  createDrawingLivePreviewToken,
  publishDrawingLivePreview,
  type DrawingLivePreviewContext,
} from "./drawingLivePreview";

/**
 * Pixel-space hit-testing input.
 *
 * Hit resolution must use the pixel under the pointer. Re-projecting the
 * pointer's data point (`toX(p.time)`) can land part of a bar away from the
 * pixel the user sees. The body can still hit while a nearby endpoint misses,
 * losing the hover halo or starting a body move instead of an endpoint resize.
 */
function pointerPixelsOption(
  e: PointerEvent | MouseEvent,
  canvas: HTMLCanvasElement | null | undefined,
): { pointerPixels?: { x: number; y: number } } {
  if (!canvas) return {};
  // Canvas CSS pixels: the same space `toX` / `toY` and the renderer use, and
  // the space the drawing test harness inspects.
  const rect = canvas.getBoundingClientRect();
  return {
    pointerPixels: { x: e.clientX - rect.left, y: e.clientY - rect.top },
  };
}

/**
 * The transform pointer session: every pointer event that happens while the user
 * is editing an existing drawing — moving it, resizing a handle, erasing with the
 * eraser, marquee-selecting, and the context menu / double-click affordances.
 *
 * Extracted from `useDrawingInteractionManager`. Its sibling
 * `useCreationPointerSession` handles "while creating"; this one handles "while
 * editing". Both subscribe to the same canvas, guarded so they never run at once.
 *
 * These are the hook's own refs (not refs from an argument), so writing
 * `.current` here is fine — no React Compiler immutability concern.
 */

export type TransformPointerSessionOptions = {
  activePointerIdRef: RefObject<any>;
  canvasRef: RefObject<any>;
  creationSessionRef: RefObject<any>;
  dragActiveRef: RefObject<any>;
  dragMoveCoalescerRef: RefObject<any>;
  drawingIdRef: RefObject<any>;
  eraseSessionRef: RefObject<any>;
  freezeChartRef: RefObject<any>;
  hoverRafRef: RefObject<any>;
  isDelegatedDrawingRef: RefObject<any>;
  livePointsRef: RefObject<any>;
  livePointsWorkRef: RefObject<any>;
  livePreviewSessionRef: RefObject<any>;
  machineRef: RefObject<any>;
  openDrawingSettingsRef: RefObject<any>;
  originalGannRef: RefObject<any>;
  originalResolvedTradeRef: RefObject<any>;
  pendingGannRatioRef: RefObject<any>;
  pendingHoverEventRef: RefObject<any>;
  pointerClaimedRef: RefObject<any>;
  scheduleRedrawRef: RefObject<any>;
  selectionSessionRef: RefObject<any>;
  shouldDelegateCursorRef: RefObject<any>;
  snapPointRef: RefObject<any>;
  suppressNativeDoubleClickUntilRef: RefObject<any>;
  transformSessionRef: RefObject<any>;
  transition: (next: Partial<Machine>, publish?: boolean) => void;
  reset: () => void;
  applyCreationOutcome: (outcome: any) => void;
  capturePointer: (event: PointerEvent, fallback: Element) => void;
  releaseCapture: () => void;
  cancelHoverFrame: () => void;
  setHovered: (
    id: string | null,
    cursor: string | null,
    anchorIndex?: number | null,
    keepToolbar?: boolean,
  ) => void;
  setLineTextClickOwner: (id: string | null) => void;
  getState: () => any;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  fromEvent: (e: PointerEvent) => Point | null;
  addDrawing: (d: Drawing) => void;
  removeDrawing: (id: string) => void;
  selectDrawing: (id: string | null) => void;
  toggleSelectDrawing: (id: string) => void;
  setActiveTool: (tool: DrawingTool) => void;
  commitMoves: (changes: readonly DrawingMoveChange[]) => void;
  executeCommand?: (command: Command) => void;
  setCtxMenu: (menu: any) => void;
  scheduleRedraw: () => void;
};

export function useTransformPointerSession(options: TransformPointerSessionOptions) {
  const {
    activePointerIdRef,
    canvasRef,
    creationSessionRef,
    dragActiveRef,
    dragMoveCoalescerRef,
    drawingIdRef,
    eraseSessionRef,
    freezeChartRef,
    hoverRafRef,
    isDelegatedDrawingRef,
    livePointsRef,
    livePointsWorkRef,
    livePreviewSessionRef,
    machineRef,
    openDrawingSettingsRef,
    originalGannRef,
    originalResolvedTradeRef,
    pendingGannRatioRef,
    pendingHoverEventRef,
    pointerClaimedRef,
    scheduleRedrawRef,
    selectionSessionRef,
    shouldDelegateCursorRef,
    snapPointRef,
    suppressNativeDoubleClickUntilRef,
    transformSessionRef,
    transition,
    reset,
    applyCreationOutcome,
    capturePointer,
    releaseCapture,
    cancelHoverFrame,
    setHovered,
    setLineTextClickOwner,
    getState,
    toX,
    toY,
    fromEvent,
    addDrawing,
    removeDrawing,
    selectDrawing,
    toggleSelectDrawing,
    setActiveTool,
    commitMoves,
    executeCommand,
    setCtxMenu,
    scheduleRedraw,
  } = options;

  const livePreviewContextRef = useRef<DrawingLivePreviewContext | null>(null);
  const livePreviewOriginalsRef = useRef<Map<string, Drawing>>(new Map());

  useEffect(() => {
    // Track the transform session owned by this effect. Cleanup must not inspect
    // machineRef.current: the manager may have replaced it since this effect
    // was installed, and this token is the precise preview session to release.
    let activeTransformPreviewToken: string | null = null;
    const resetTransformSession = () => {
      reset();
      activeTransformPreviewToken = null;
    };
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleDown = (e: PointerEvent) => {
      // One active pointer owns the transform transaction. A second touch must
      // not replace its capture target/session while the first is still down.
      if (machineRef.current.state !== "Idle" || activePointerIdRef.current != null) return;
      const cur = getState();
      const modeInteraction = getDrawingToolManifestEntry(
        cur.activeTool,
      ).modeInteraction;
      if (!modeInteraction || modeInteraction === "pass-through") return;
      // Ignore clicks that land on the floating drawing settings toolbar /
      // its popovers — they must not deselect the drawing or start a drag.
      if (isOverDrawingUI(e)) return;
      if (!canvas || !isOverCanvas(e, canvas)) return;
      const p = fromEvent(e);
      if (!p || !cur.ctxReady) return;
      if (modeInteraction === "zoom-in") {
        return;
      }
      if (modeInteraction === "erase") {
        if (cur.drawingsLocked || e.button !== 0) return;
        const drawing = eraseSessionRef.current.pick(cur.drawings, p);
        if (!drawing || drawing.locked) return;
        e.preventDefault();
        e.stopPropagation();
        if (executeCommand) {
          executeCommand(new DeleteDrawingCommand(addDrawing, removeDrawing, drawing));
        } else {
          removeDrawing(drawing.id);
        }
        selectDrawing(null);
        scheduleRedrawRef.current();
        return;
      }
      const legacyDrawings = cur.drawings.filter(
        (drawing: Drawing) => !isDelegatedDrawingRef.current?.(drawing),
      );
      const hit = hitTest(legacyDrawings, p, toX, toY, {
        selectedDrawingIds: cur.selectedDrawingIds,
        pointerType: e.pointerType,
        // The vertical line's square handle sits at the pane middle, which only
        // the pane height can express.
        paneHeight: cur.paneHeight,
        ...pointerPixelsOption(e, canvas),
      });
      if (!hit && shouldDelegateCursorRef.current?.()) return;
      if (hit) e.stopPropagation();
      if (e.button === 0 && !e.ctrlKey && !e.metaKey) {
        // User requirement: only a body or endpoint click arms the blank label.
        // Hover alone and a midpoint press must not arm it.
        const eligible = hit && (hit.target === "body" || hit.anchorIndex === 0 || hit.anchorIndex === 1);
        setLineTextClickOwner(eligible ? hit.drawing.id : null);
      }
      setHovered(
        hit?.drawing.id ?? null,
        hit ? drawingHitCursor(hit.target === "body") : null,
        hit?.target === "body" ? -1 : hit?.anchorIndex ?? -1,
      );
      const legacySelectedDrawingIds = new Set(
        [...cur.selectedDrawingIds].filter((id) =>
          legacyDrawings.some((drawing: Drawing) => drawing.id === id),
        ),
      );
      const outcomes = selectionSessionRef.current.pointerDown({
        hit,
        clientX: e.clientX,
        clientY: e.clientY,
        timeStamp: e.timeStamp,
        button: e.button,
        toggleSelection: e.ctrlKey || e.metaKey,
        drawingsLocked: cur.drawingsLocked,
        selectedDrawingIds: legacySelectedDrawingIds,
        drawings: legacyDrawings,
      });

      for (const outcome of outcomes) {
        if (outcome.kind === "toggle") {
          toggleSelectDrawing(outcome.drawingId);
          continue;
        }
        if (outcome.kind === "select") {
          selectDrawing(outcome.drawingId);
          continue;
        }
        if (outcome.kind === "open-settings") {
          e.preventDefault();
          e.stopImmediatePropagation();
          e.stopPropagation();
          suppressNativeDoubleClickUntilRef.current = e.timeStamp + 500;
          openDrawingSettingsRef.current?.(outcome.drawingId);
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        activePointerIdRef.current = e.pointerId;
        pointerClaimedRef.current = true;
        dragActiveRef.current = true;
        capturePointer(e, canvas);
        freezeChartRef.current?.(true);

        const transformSession = new TransformSession({
          drawing: outcome.drawing,
          dragStart: p,
          anchorIndex: outcome.anchorIndex,
          mode: outcome.mode,
          selectedDrawings: outcome.selectedDrawings,
          adapterContext: cur.adapterContext,
        });
        transformSessionRef.current = transformSession;
        const previewToken = createDrawingLivePreviewToken();
        livePreviewSessionRef.current = previewToken;
        activeTransformPreviewToken = previewToken;
        const store = getDefaultStore();
        livePreviewContextRef.current = {
          symbol: cur.symbol,
          layoutId: store.get(drawingLayoutIdAtom),
          chartId: store.get(drawingChartIdAtom),
        };
        livePreviewOriginalsRef.current = new Map(
          [outcome.drawing, ...(outcome.selectedDrawings ?? [])].map((drawing: Drawing) => [
            drawing.id,
            drawing,
          ]),
        );
        originalGannRef.current = outcome.drawing.gann;
        originalResolvedTradeRef.current =
          outcome.drawing.tradeStatus === "tp_hit" ||
          outcome.drawing.tradeStatus === "sl_hit"
            ? {
                drawingId: outcome.drawing.id,
                tradeStatus: outcome.drawing.tradeStatus,
                hitTime: outcome.drawing.hitTime,
                hitPrice: outcome.drawing.hitPrice,
              }
            : null;
        drawingIdRef.current = outcome.drawing.id;
        livePointsWorkRef.current.clear();
        livePointsRef.current = null;
        cancelHoverFrame();

        transition({
          state: outcome.mode === "move" ? "MovingDrawing" : "ResizingHandle",
          drawingId: outcome.drawing.id,
          drawingTool: outcome.drawing.tool,
          dragAnchor: outcome.anchorIndex,
          dragStart: p,
          dragOrig: transformSession.primaryOriginal,
          multiDragOrig: new Map(transformSession.multiOriginals),
        });
      }
    };

    const applyDragMove = (e: PointerEvent) => {
      const m = machineRef.current;
      if (
        (m.state !== "MovingDrawing" && m.state !== "ResizingHandle") ||
        !transformSessionRef.current ||
        (activePointerIdRef.current != null && e.pointerId !== activePointerIdRef.current)
      ) {
        return;
      }
      const rawPoint = fromEvent(e);
      if (!rawPoint) return;
      const session = transformSessionRef.current;
      const definition = getDrawingToolManifestEntry(session.tool);
      // A constrained ratio belongs only to the current sample. Releasing Shift
      // before pointer-up must not commit a ratio captured by an earlier frame.
      pendingGannRatioRef.current = null;
      let p = definition.magnetEligible && snapPointRef.current
        ? session.pointerAdjustedForSnap(rawPoint, (point: Point) =>
          snapPointRef.current!(point, session.tool, e),
        )
        : rawPoint;
      if (e.shiftKey && session.mode === "move") {
        p = constrainMovePointerToAxis(session.dragStart, p, toX, toY);
      }
      if (
        definition.gannScaleConstraint === "price-bar-ratio" &&
        definition.gannFamily &&
        session.mode === "resize" &&
        !session.isMulti &&
        session.primaryOriginal.length === 2
      ) {
        const current = getState();
        const drawing = current.drawings.find((item: Drawing) => item.id === session.drawingId);
        const constrained = drawing
          ? constrainGannResize(
            drawing,
            definition.gannFamily,
            session.primaryOriginal,
            session.anchorIndex,
            p,
            current.adapterContext,
            e.shiftKey,
          )
          : null;
        if (constrained && drawing) {
          p = constrained.point;
          if (e.shiftKey) {
            pendingGannRatioRef.current = {
              drawingId: drawing.id,
              gann: constrained.gann,
            };
          }
        }
      }
      if (
        e.shiftKey &&
        definition.angleConstraint === "45-degree" &&
        definition.handleProfile === "raw-points" &&
        session.mode === "resize" &&
        session.primaryOriginal.length === 2
      ) {
        const opposite = session.primaryOriginal[session.anchorIndex === 0 ? 1 : 0];
        if (opposite) p = constrainPointTo45Degrees(opposite, p, toX, toY);
      }
      const multiMap = livePointsWorkRef.current;
      multiMap.clear();
      for (const [id, points] of session.update(p)) {
        multiMap.set(id, points);
      }
      // The pointer stays a pointing hand until the body actually moves.
      const primary = multiMap.get(session.drawingId);
      if (m.state === "MovingDrawing" && m.dragAnchor < 0 && primary &&
          session.hasChanged(session.drawingId, primary)) {
        setHovered(session.drawingId, "grabbing");
      }
      livePointsRef.current = multiMap;
      const previewToken = livePreviewSessionRef.current as string | null;
      const previewSource = livePreviewContextRef.current;
      if (previewToken && previewSource) {
        const previews: Drawing[] = [];
        for (const [id, points] of multiMap) {
          const original = livePreviewOriginalsRef.current.get(id);
          if (!original) continue;
          const pendingGann = pendingGannRatioRef.current;
          previews.push({
            ...original,
            points: points.map((point: Point) => ({ ...point })),
            ...(pendingGann?.drawingId === id ? { gann: pendingGann.gann } : {}),
          });
        }
        publishDrawingLivePreview(previewToken, previewSource, previews);
      }
      scheduleRedrawRef.current();
    };
    const dragMoves = new PointerFrameCoalescer<PointerEvent>(applyDragMove);
    dragMoveCoalescerRef.current = dragMoves;

    const handleMove = (e: PointerEvent) => {
      const m = machineRef.current;
      if (m.state === "MovingDrawing" || m.state === "ResizingHandle") {
        e.preventDefault();
        e.stopPropagation();
        if (activePointerIdRef.current == null || e.pointerId === activePointerIdRef.current) {
          dragMoves.push(latestPointerSample(e));
        }
        return;
      }
      // The drawing-mode listener owns preview input. Avoid duplicate state,
      // layout and hit-test work in this sibling document listener.
      if (m.state !== "Idle") return;
      // Hover
      if (!canvas || !isOverCanvas(e, canvas)) {
        cancelHoverFrame();
        setHovered(null, null);
        return;
      }
      // Keep the hovered drawing's toolbar alive while the pointer travels
      // from the drawing to the floating toolbar itself.
      if (isOverDrawingUI(e)) return;
      // Hover feedback (anchors + the TV 20% halo) exists only in selection mode:
      // while a drawing tool is armed, `handleMove` must not paint handles. Keep
      // this guard in mind when writing browser evidence — a stale drawing tool
      // looks like "the halo is broken".
      const cur = getState();
      if (
        getDrawingToolManifestEntry(cur.activeTool).modeInteraction !==
        "selection"
      ) {
        setHovered(null, null);
        return;
      }
      pendingHoverEventRef.current = e;
      if (hoverRafRef.current == null) {
        hoverRafRef.current = requestAnimationFrame(() => {
          hoverRafRef.current = null;
          const event = pendingHoverEventRef.current;
          pendingHoverEventRef.current = null;
          const state = getState();
          if (
            !event ||
            machineRef.current.state !== "Idle" ||
            getDrawingToolManifestEntry(state.activeTool).modeInteraction !==
              "selection"
          ) {
            return;
          }
          // Hit-test the pixel under the pointer, not the re-projected data
          // point: the inverse projection can land part of a bar away, which
          // keeps the body hit but drops a nearby handle (that is what hid the
          // trend-line middle-point hover halo).
          const hit = hitTest(
            state.drawings.filter((drawing: Drawing) => !isDelegatedDrawingRef.current?.(drawing)),
            null,
            toX,
            toY,
            {
            selectedDrawingIds: state.selectedDrawingIds,
            pointerType: event.pointerType,
            paneHeight: state.paneHeight,
            ...pointerPixelsOption(event, canvasRef.current),
            },
          );
          const nextHoveredId = hit?.drawing.id ?? null;
          // Retain the toolbar owner while moving over chart whitespace; it is
          // cleared on chart exit or a blank click. The cursor still reflects
          // the actual pointer hit, so it never looks draggable over empty space.
          if (nextHoveredId !== null) {
            setHovered(
              nextHoveredId,
              drawingHitCursor(hit?.target === "body"),
              // Anchor identity drives the TradingView hover halo (shared by
              // every tool through the common anchor renderer).
              hit?.target === "body" ? -1 : hit?.anchorIndex ?? -1,
            );
          } else {
            setHovered(null, null, -1, true);
          }
        });
      }
    };

    const handleUp = (e: PointerEvent) => {
      const m = machineRef.current;
      const pointerMatches =
        activePointerIdRef.current == null || e.pointerId === activePointerIdRef.current;
      if (
        (m.state === "MovingDrawing" || m.state === "ResizingHandle") &&
        !pointerMatches
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Always release the chart-event block on any pointer release, even if the
      // machine never reached a drag state, so the blocker can never get stuck.
      dragActiveRef.current = false;

      if (
        (m.state === "MovingDrawing" || m.state === "ResizingHandle") &&
        pointerMatches
      ) {
        e.preventDefault();
        e.stopPropagation();
        dragMoves.flush(e);
        const multiMap = livePointsRef.current;
        if (multiMap && multiMap.size > 0) {
          const session = transformSessionRef.current;
          const changes: DrawingMoveChange[] = [];
          for (const [id, pts] of multiMap) {
            const pendingGann = pendingGannRatioRef.current;
            const hasGannChange = pendingGann?.drawingId === id;
            if (!session?.hasChanged(id, pts) && !hasGannChange) continue;
            const orig = session?.originalPointsFor(id);
            if (!orig) continue;
            const resolvedTrade =
              originalResolvedTradeRef.current?.drawingId === id
                ? originalResolvedTradeRef.current
                : null;
            changes.push({
              id,
              newPatch: {
                points: pts,
                ...(hasGannChange ? { gann: pendingGann?.gann } : {}),
                ...(resolvedTrade
                  ? {
                      tradeStatus: undefined,
                      hitTime: undefined,
                      hitPrice: undefined,
                    }
                  : {}),
              },
              oldPatch: {
                points: orig,
                ...(hasGannChange ? { gann: originalGannRef.current } : {}),
                ...(resolvedTrade
                  ? {
                      tradeStatus: resolvedTrade.tradeStatus,
                      hitTime: resolvedTrade.hitTime,
                      hitPrice: resolvedTrade.hitPrice,
                    }
                  : {}),
              },
            });
          }
          if (changes.length > 0) {
            commitMoves(changes);
          }
        }
        releaseCapture();
        livePointsRef.current = null;
        livePointsWorkRef.current.clear();
        drawingIdRef.current = null;
        if (m.state === "MovingDrawing" && m.dragAnchor < 0) {
          setHovered(m.drawingId, "pointer");
        }
        resetTransformSession();
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      // Intentional: read the machine state as it is *now*, at cleanup time.
      const state = machineRef.current.state;
      if (state !== "MovingDrawing" && state !== "ResizingHandle") return;
      if (activePointerIdRef.current != null && e.pointerId !== activePointerIdRef.current) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      dragMoves.cancel();
      setHovered(null, null);
      resetTransformSession();
    };

    const handleCtx = (e: MouseEvent) => {
      const m = machineRef.current;
      const cur = getState();
      if (isOverDrawingUI(e)) return;
      if (!canvas || !isOverCanvas(e, canvas)) return;
      if (m.state === "Drawing") {
        e.preventDefault();
        // Right-click finishes an in-progress freeform draw (else cancels).
        const session = creationSessionRef.current;
        if (session) applyCreationOutcome(session.finish());
        else resetTransformSession();
        return;
      }
      const p = fromEvent(e as unknown as PointerEvent);
      if (!p) return;
      const hit = hitTest(
        cur.drawings.filter((drawing: Drawing) => !isDelegatedDrawingRef.current?.(drawing)),
        p,
        toX,
        toY,
        {
        selectedDrawingIds: cur.selectedDrawingIds,
        pointerType: "mouse",
        paneHeight: cur.paneHeight,
        },
      );
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        setCtxMenu({ id: hit.drawing.id, x: e.clientX, y: e.clientY });
      }
    };

    // Settings open on the second pointerdown so the interaction manager can
    // arbitrate before a drag begins. Consume the matching native dblclick too,
    // otherwise lightweight-charts can also reset/zoom the viewport afterward.
    const handleNativeDoubleClick = (e: MouseEvent) => {
      const suppressUntil = suppressNativeDoubleClickUntilRef.current;
      if (suppressUntil <= 0 || e.timeStamp > suppressUntil) return;
      suppressNativeDoubleClickUntilRef.current = 0;
      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
    };

    // While a body-move / handle-resize drag is in progress, swallow the raw
    // mouse / touch / wheel events in the capture phase so they never reach
    // lightweight-charts' own listeners (which pan & scale the view). This is
    // what actually stops the "view jump": LWC reacts to mousedown/mousemove,
    // and the drawing canvas being pointerEvents:"none" means those events would
    // otherwise flow straight to the chart underneath.
    const blockChartEvent = (e: Event) => {
      if (!dragActiveRef.current) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
    };

    document.addEventListener("pointerdown", handleDown, true);
    document.addEventListener("pointermove", handleMove, true);
    document.addEventListener("pointerup", handleUp, true);
    document.addEventListener("pointercancel", handlePointerCancel, true);
    document.addEventListener("pointerleave", handleUp, true);
    document.addEventListener("contextmenu", handleCtx, true);
    document.addEventListener("dblclick", handleNativeDoubleClick, true);
    document.addEventListener("mousedown", blockChartEvent, true);
    document.addEventListener("mousemove", blockChartEvent, true);
    document.addEventListener("wheel", blockChartEvent, true);
    document.addEventListener("touchstart", blockChartEvent, {
      capture: true,
      passive: false,
    });
    document.addEventListener("touchmove", blockChartEvent, {
      capture: true,
      passive: false,
    });
    return () => {
      document.removeEventListener("pointerdown", handleDown, true);
      document.removeEventListener("pointermove", handleMove, true);
      document.removeEventListener("pointerup", handleUp, true);
      document.removeEventListener("pointercancel", handlePointerCancel, true);
      document.removeEventListener("pointerleave", handleUp, true);
      document.removeEventListener("contextmenu", handleCtx, true);
      document.removeEventListener("dblclick", handleNativeDoubleClick, true);
      document.removeEventListener("mousedown", blockChartEvent, true);
      document.removeEventListener("mousemove", blockChartEvent, true);
      document.removeEventListener("wheel", blockChartEvent, true);
      document.removeEventListener("touchstart", blockChartEvent, true);
      document.removeEventListener("touchmove", blockChartEvent, true);
      dragMoves.cancel();
      if (dragMoveCoalescerRef.current === dragMoves) {
        dragMoveCoalescerRef.current = null;
      }
      cancelHoverFrame();
      if (activeTransformPreviewToken !== null) resetTransformSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
