"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { DrawingTool } from "@/types";

interface LocalPoint {
  x: number;
  y: number;
}

interface DemonstrationStroke {
  id: number;
  points: LocalPoint[];
  expiresAt: number;
}

const DEMONSTRATION_LIFETIME_MS = 2_800;
const DEMONSTRATION_FADE_MS = 1_200;

function isInside(element: HTMLElement, event: PointerEvent): boolean {
  const rect = element.getBoundingClientRect();
  return event.clientX >= rect.left && event.clientX <= rect.right &&
    event.clientY >= rect.top && event.clientY <= rect.bottom;
}

function localPoint(element: HTMLElement, event: PointerEvent): LocalPoint {
  const rect = element.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function cursorFor(tool: DrawingTool): string {
  if (tool === "crosshair") return "crosshair";
  if (tool === "dotCursor" || tool === "magicCursor") return "none";
  if (tool === "eraser") return "cell";
  if (tool === "demonstrationCursor") return "crosshair";
  return tool === "cursor" ? "default" : "crosshair";
}

/**
 * Non-persistent TradingView cursor behavior. Dot and Magic are visual pointer
 * variants. Demonstration owns Alt/Option + pointer strokes and lets them fade
 * without touching drawing history or persistence.
 */
export function CursorModeOverlay({
  activeTool,
  color,
  canvasRef,
  cursorStyle,
  onZoomArea,
}: {
  activeTool: DrawingTool;
  color: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cursorStyle?: string;
  onZoomArea?: (area: { left: number; top: number; right: number; bottom: number }) => void;
}) {
  const strokesRef = useRef<DemonstrationStroke[]>([]);
  const activeStrokeRef = useRef<DemonstrationStroke | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const nextStrokeIdRef = useRef(1);
  const frameRef = useRef<number | null>(null);
  const pointerRef = useRef<LocalPoint | null>(null);
  const zoomPointerRef = useRef<{ id: number; start: LocalPoint } | null>(null);
  const [zoomArea, setZoomArea] = useState<{ left: number; top: number; right: number; bottom: number } | null>(null);
  const overlayRef = useRef<SVGSVGElement | null>(null);
  const [frame, setFrame] = useState(0);

  // The overlay svg is rendered as a sibling of the drawing canvas, so its
  // parent is the same interaction container. Reaching the container through
  // this component's own ref keeps the cursor write off the borrowed canvasRef.
  useEffect(() => {
    const root = overlayRef.current?.parentElement;
    if (!root) return;
    const previousCursor = root.style.cursor;
    root.style.cursor = cursorStyle ?? cursorFor(activeTool);
    // Keep the drawing hand above the chart library's inline hover cursor.
    if (cursorStyle === "pointer" || cursorStyle === "grabbing") {
      root.dataset.drawingBodyCursor = cursorStyle;
    }
    return () => {
      delete root.dataset.drawingBodyCursor;
      root.style.cursor = previousCursor;
    };
  }, [activeTool, cursorStyle]);

  useEffect(() => {
    const root = canvasRef.current?.parentElement;
    if (!root) return;

    const scheduleFrame = () => {
      if (frameRef.current != null) return;
      frameRef.current = requestAnimationFrame((now) => {
        frameRef.current = null;
        strokesRef.current = strokesRef.current.filter(
          (stroke) => stroke.expiresAt > now,
        );
        setFrame((value) => value + 1);
        if (strokesRef.current.length > 0) scheduleFrame();
      });
    };

    const handleMove = (event: PointerEvent) => {
      if (activeTool === "zoomIn" && zoomPointerRef.current?.id === event.pointerId) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const start = zoomPointerRef.current.start;
        const end = localPoint(root, event);
        setZoomArea({
          left: Math.min(start.x, end.x),
          top: Math.min(start.y, end.y),
          right: Math.max(start.x, end.x),
          bottom: Math.max(start.y, end.y),
        });
        return;
      }
      if (isInside(root, event)) {
        pointerRef.current = localPoint(root, event);
      } else if (activePointerRef.current == null) {
        pointerRef.current = null;
      }

      if (
        activeTool !== "demonstrationCursor" ||
        activePointerRef.current !== event.pointerId ||
        !activeStrokeRef.current
      ) {
        if (activeTool === "dotCursor" || activeTool === "magicCursor") {
          setFrame((value) => value + 1);
        }
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const point = localPoint(root, event);
      const points = activeStrokeRef.current.points;
      const previous = points.at(-1);
      if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 1.5) {
        points.push(point);
      }
      scheduleFrame();
    };

    const handleDown = (event: PointerEvent) => {
      if (activeTool === "zoomIn" && event.button === 0 && isInside(root, event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const start = localPoint(root, event);
        zoomPointerRef.current = { id: event.pointerId, start };
        setZoomArea({ left: start.x, top: start.y, right: start.x, bottom: start.y });
        return;
      }
      if (
        activeTool !== "demonstrationCursor" ||
        !event.altKey ||
        event.button !== 0 ||
        !isInside(root, event)
      ) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const stroke: DemonstrationStroke = {
        id: nextStrokeIdRef.current++,
        points: [localPoint(root, event)],
        expiresAt: performance.now() + DEMONSTRATION_LIFETIME_MS,
      };
      strokesRef.current.push(stroke);
      activeStrokeRef.current = stroke;
      activePointerRef.current = event.pointerId;
      scheduleFrame();
    };

    const finishStroke = (event: PointerEvent) => {
      const zoom = zoomPointerRef.current;
      if (activeTool === "zoomIn" && zoom?.id === event.pointerId) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const end = localPoint(root, event);
        const area = {
          left: Math.min(zoom.start.x, end.x),
          top: Math.min(zoom.start.y, end.y),
          right: Math.max(zoom.start.x, end.x),
          bottom: Math.max(zoom.start.y, end.y),
        };
        zoomPointerRef.current = null;
        setZoomArea(null);
        if (event.type === "pointerup" && area.right - area.left >= 8 && area.bottom - area.top >= 8) {
          onZoomArea?.(area);
        }
        return;
      }
      if (activePointerRef.current !== event.pointerId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const stroke = activeStrokeRef.current;
      if (stroke && stroke.points.length === 1) {
        const point = stroke.points[0];
        stroke.points.push({ x: point.x + 0.01, y: point.y + 0.01 });
      }
      activeStrokeRef.current = null;
      activePointerRef.current = null;
      scheduleFrame();
    };

    const handleLeave = (event: PointerEvent) => {
      if (!isInside(root, event) && activePointerRef.current == null) {
        pointerRef.current = null;
        setFrame((value) => value + 1);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !zoomPointerRef.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      zoomPointerRef.current = null;
      setZoomArea(null);
    };

    window.addEventListener("pointerdown", handleDown, true);
    window.addEventListener("pointermove", handleMove, true);
    window.addEventListener("pointerup", finishStroke, true);
    window.addEventListener("pointercancel", finishStroke, true);
    window.addEventListener("pointerout", handleLeave, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", handleDown, true);
      window.removeEventListener("pointermove", handleMove, true);
      window.removeEventListener("pointerup", finishStroke, true);
      window.removeEventListener("pointercancel", finishStroke, true);
      window.removeEventListener("pointerout", handleLeave, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      activeStrokeRef.current = null;
      activePointerRef.current = null;
      zoomPointerRef.current = null;
    };
  }, [activeTool, canvasRef, onZoomArea]);

  const now = typeof performance === "undefined" ? 0 : performance.now();
  const pointer = pointerRef.current;
  const showDot = activeTool === "dotCursor" && pointer;
  const showMagic = activeTool === "magicCursor" && pointer;
  void frame;

  return (
    <svg
      ref={overlayRef}
      data-cursor-mode-overlay
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-6 h-full w-full overflow-visible"
    >
      {strokesRef.current.map((stroke) => {
        const remaining = stroke.expiresAt - now;
        const opacity = Math.max(
          0,
          Math.min(1, remaining / DEMONSTRATION_FADE_MS),
        );
        return (
          <polyline
            key={stroke.id}
            points={stroke.points.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={opacity * 0.72}
          />
        );
      })}
      {activeTool === "zoomIn" && zoomArea && (
        <rect
          data-zoom-selection
          x={zoomArea.left}
          y={zoomArea.top}
          width={zoomArea.right - zoomArea.left}
          height={zoomArea.bottom - zoomArea.top}
          fill="rgba(41, 98, 255, 0.16)"
          stroke="#2962ff"
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      )}
      {showDot && (
        <circle
          cx={pointer.x}
          cy={pointer.y}
          r={3.5}
          fill={color}
          stroke="rgba(255,255,255,0.9)"
          strokeWidth={1}
        />
      )}
      {showMagic && (
        <text
          x={pointer.x + 4}
          y={pointer.y - 4}
          fill={color}
          fontSize={20}
          fontWeight={700}
          textAnchor="middle"
        >
          ✦
        </text>
      )}
    </svg>
  );
}
