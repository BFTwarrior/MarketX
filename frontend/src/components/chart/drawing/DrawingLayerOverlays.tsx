"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Drawing } from "@/types";
import type { Translate } from "@/i18n/localization";
import { Plus } from "lucide-react";
import { DrawingContextMenu, type DrawingMenuState } from "../DrawingContextMenu";
import { DrawingSettingsToolbar } from "../DrawingSettingsToolbar";
import { CursorModeOverlay } from "./CursorModeOverlay";
import { TextEditor } from "./TextEditor";
import {
  boundedTextEditorWidth,
  shapeTextEditorY,
  STANDALONE_TEXT_EDITOR_WIDTH,
} from "./drawingLayerGeometry";
import { TextEditSession, type TextEditOutcome } from "./interaction/TextEditSession";
import type { DrawingOverlayTargets } from "./useDrawingOverlayTargets";

export function DrawingLayerCanvasChrome(props: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  activeTool: Drawing["tool"];
  drawColor: string;
  cursorStyle: string;
  zoomToArea: (area: { left: number; top: number; right: number; bottom: number }) => void;
  textEditSession: TextEditSession | null;
  hoveredDrawingId: string | null;
  onEditText: (drawingId: string) => void;
  ctxMenu: DrawingMenuState | null;
  setCtxMenu: (menu: DrawingMenuState | null) => void;
}) {
  const {
    canvasRef,
    activeTool,
    drawColor,
    cursorStyle,
    zoomToArea,
    textEditSession,
    hoveredDrawingId,
    onEditText,
    ctxMenu,
    setCtxMenu,
  } = props;
  return (
    <>
      <canvas
        ref={canvasRef}
        data-drawing-canvas
        className="absolute inset-0 h-full w-full"
        style={{ cursor: cursorStyle, pointerEvents: "none", zIndex: 5 }}
      />
      <CursorModeOverlay
        activeTool={activeTool}
        color={drawColor}
        canvasRef={canvasRef}
        cursorStyle={cursorStyle}
        onZoomArea={zoomToArea}
      />
      {!textEditSession && (
        <DrawingSettingsToolbar
          hoveredDrawingId={hoveredDrawingId}
          onEditText={onEditText}
        />
      )}
      {ctxMenu && (
        <DrawingContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
      )}
    </>
  );
}

export function DrawingLayerTextTargets(props: {
  targets: DrawingOverlayTargets;
  textEditSession: TextEditSession | null;
  setTextEditSession: Dispatch<SetStateAction<TextEditSession | null>>;
  t: Translate;
  lineTextHintOwner: string | null;
}) {
  const { targets, textEditSession, setTextEditSession, t, lineTextHintOwner } = props;
  const {
    shapeLabelTarget,
    trendLineTextTarget,
    axisPriceTextTarget,
    axisTimeTextTarget,
    offsetBlankTextTarget,
  } = targets;

  return (
    <>
      {shapeLabelTarget && textEditSession?.editorKind !== "shape-center" && (
        <button
          type="button"
          data-chart-ui
          aria-label={shapeLabelTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          title={shapeLabelTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(TextEditSession.attached(shapeLabelTarget.drawing, "shape-center"))
          }
          className={
            shapeLabelTarget.drawing.text
              ? "absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-text"
              : "absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-1 text-[12px] text-ink-muted hover:bg-terminal-hover/70 hover:text-ink"
          }
          style={{
            left: shapeLabelTarget.x,
            top: shapeLabelTarget.y,
            width: shapeLabelTarget.drawing.text
              ? Math.min(shapeLabelTarget.width, 160)
              : undefined,
            height: shapeLabelTarget.drawing.text ? 22 : undefined,
            pointerEvents: "auto",
          }}
        >
          {!shapeLabelTarget.drawing.text && (
            <>
              <Plus size={13} /> {t("drawing.addText")}
            </>
          )}
        </button>
      )}
      {trendLineTextTarget && (!offsetBlankTextTarget || lineTextHintOwner === trendLineTextTarget.drawing.id) &&
        textEditSession?.editorKind !== "line-midpoint" && (
        <button
          type="button"
          data-chart-ui
          aria-label={trendLineTextTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          title={trendLineTextTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(TextEditSession.attached(trendLineTextTarget.drawing, "line-midpoint"))
          }
          className="absolute z-10 flex cursor-text items-center justify-center gap-1 whitespace-nowrap"
          style={{
            left: trendLineTextTarget.x,
            top: trendLineTextTarget.y,
            width: trendLineTextTarget.drawing.text
              ? Math.max(72, Math.min(trendLineTextTarget.drawing.text.length * 7 + 24, 220))
              : 104,
            height: 24,
            color: trendLineTextTarget.drawing.textColor || trendLineTextTarget.drawing.color,
            fontSize: trendLineTextTarget.drawing.fontSize ?? 12,
            transform: offsetBlankTextTarget
              ? `translate(-50%, -50%) rotate(${trendLineTextTarget.angle}deg) translate(0px, -14px)`
              : `translate(-50%, -50%) rotate(${trendLineTextTarget.angle}deg)`,
            pointerEvents: "auto",
            background: "transparent",
          }}
        >
          {offsetBlankTextTarget && (
            <span aria-hidden="true" className="inline-flex items-center gap-1 opacity-50">
              <Plus size={12} /> {t("drawing.addText")}
            </span>
          )}
        </button>
      )}
      {axisPriceTextTarget && textEditSession?.editorKind !== "axis-price" && (
        <button
          type="button"
          data-chart-ui
          aria-label={axisPriceTextTarget.drawing.text ? t("drawing.editPriceLineText") : t("drawing.addPriceLineText")}
          title={axisPriceTextTarget.drawing.text ? t("drawing.editPriceLineText") : t("drawing.addPriceLineText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(TextEditSession.attached(axisPriceTextTarget.drawing, "axis-price"))
          }
          className="absolute z-10 cursor-text"
          style={{
            left: axisPriceTextTarget.x,
            top: axisPriceTextTarget.y,
            width: axisPriceTextTarget.width,
            height: axisPriceTextTarget.height ?? 20,
            transform: "translate(-50%, -50%)",
            pointerEvents: "auto",
            background: "transparent",
          }}
        />
      )}
      {axisTimeTextTarget && textEditSession?.editorKind !== "axis-time" && (
        <button
          type="button"
          data-chart-ui
          aria-label={axisTimeTextTarget.drawing.text ? t("drawing.editTimeLineText") : t("drawing.addTimeLineText")}
          title={axisTimeTextTarget.drawing.text ? t("drawing.editTimeLineText") : t("drawing.addTimeLineText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(TextEditSession.attached(axisTimeTextTarget.drawing, "axis-time"))
          }
          className="absolute z-10 cursor-text"
          style={{
            left: axisTimeTextTarget.x,
            top: axisTimeTextTarget.y,
            width: axisTimeTextTarget.width,
            height: axisTimeTextTarget.height ?? 20,
            transform: "translate(-50%, -50%)",
            pointerEvents: "auto",
            background: "transparent",
          }}
        />
      )}
    </>
  );
}

export function DrawingLayerTextEditors(props: {
  targets: DrawingOverlayTargets;
  textEditSession: TextEditSession | null;
  setTextEditSession: Dispatch<SetStateAction<TextEditSession | null>>;
  applyTextEditOutcome: (outcome: TextEditOutcome) => void;
}) {
  const { targets, textEditSession, setTextEditSession, applyTextEditOutcome } = props;
  const {
    shapeTextEditorTarget,
    trendLineTextEditorTarget,
    axisPriceTextEditorTarget,
    axisTimeTextEditorTarget,
  } = targets;
  if (!textEditSession) return null;

  return (
    <>
      {textEditSession.editorKind === "shape-center" && shapeTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={shapeTextEditorTarget.x}
          y={shapeTextEditorY(shapeTextEditorTarget)}
          width={boundedTextEditorWidth(shapeTextEditorTarget.width - 12, 72)}
          fontSize={shapeTextEditorTarget.drawing.fontSize ?? 14}
          fontWeight={shapeTextEditorTarget.drawing.bold ? 700 : 400}
          italic={shapeTextEditorTarget.drawing.italic}
          color={shapeTextEditorTarget.drawing.textColor || shapeTextEditorTarget.drawing.color}
          textAlign={shapeTextEditorTarget.drawing.textHAlign ?? "center"}
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => applyTextEditOutcome(textEditSession.finish(text))}
          onCancelAction={() => applyTextEditOutcome(textEditSession.cancel())}
        />
      )}
      {textEditSession.editorKind === "line-midpoint" && trendLineTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={trendLineTextEditorTarget.x}
          y={trendLineTextEditorTarget.y}
          width={boundedTextEditorWidth(trendLineTextEditorTarget.width, 104)}
          angle={trendLineTextEditorTarget.angle}
          offsetY={-7}
          fontSize={trendLineTextEditorTarget.drawing.fontSize ?? 12}
          fontWeight={trendLineTextEditorTarget.drawing.bold ? 700 : 400}
          italic={trendLineTextEditorTarget.drawing.italic || !textEditSession.initialText.trim()}
          color={trendLineTextEditorTarget.drawing.textColor || trendLineTextEditorTarget.drawing.color}
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => applyTextEditOutcome(textEditSession.finish(text))}
          onCancelAction={() => applyTextEditOutcome(textEditSession.cancel())}
        />
      )}
      {textEditSession.editorKind === "axis-price" && axisPriceTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={axisPriceTextEditorTarget.x}
          y={axisPriceTextEditorTarget.y}
          width={boundedTextEditorWidth(axisPriceTextEditorTarget.width, 36)}
          fontSize={11}
          fontWeight={600}
          color="#fff"
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => applyTextEditOutcome(textEditSession.finish(text))}
          onCancelAction={() => applyTextEditOutcome(textEditSession.cancel())}
        />
      )}
      {textEditSession.editorKind === "axis-time" && axisTimeTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={axisTimeTextEditorTarget.x}
          y={axisTimeTextEditorTarget.y}
          width={boundedTextEditorWidth(axisTimeTextEditorTarget.width, 36)}
          fontSize={11}
          fontWeight={600}
          color="#fff"
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => applyTextEditOutcome(textEditSession.finish(text))}
          onCancelAction={() => applyTextEditOutcome(textEditSession.cancel())}
        />
      )}
      {textEditSession.editorKind === "standalone" && textEditSession.screenPoint && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={textEditSession.screenPoint.x + STANDALONE_TEXT_EDITOR_WIDTH / 2}
          y={textEditSession.screenPoint.y}
          width={STANDALONE_TEXT_EDITOR_WIDTH}
          fontSize={textEditSession.drawing.fontSize ?? 13}
          fontWeight={textEditSession.drawing.bold ? 700 : 400}
          italic={textEditSession.drawing.italic}
          color={textEditSession.drawing.textColor || textEditSession.drawing.color}
          textAlign={textEditSession.drawing.textHAlign ?? "left"}
          multiline
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => applyTextEditOutcome(textEditSession.finish(text))}
          onCancelAction={() => applyTextEditOutcome(textEditSession.cancel())}
        />
      )}
    </>
  );
}
