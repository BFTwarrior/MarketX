"use client";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { Plus } from "lucide-react";
import type { Drawing } from "@/types";
import type { DrawingMenuState } from "../DrawingContextMenu";
import { DrawingContextMenu } from "../DrawingContextMenu";
import { DrawingSettingsToolbar } from "../DrawingSettingsToolbar";
import { CursorModeOverlay } from "./CursorModeOverlay";
import { TextEditor } from "./TextEditor";
import { TextEditSession, type TextEditOutcome } from "./interaction/TextEditSession";
import { useI18n } from "@/hooks/useI18n";
import type { DrawingOverlayTargets } from "./useDrawingOverlayTargets";
import { STANDALONE_TEXT_EDITOR_WIDTH, boundedTextEditorWidth, shapeTextEditorY } from "./drawingLayerGeometry";

type SessionSetter = Dispatch<SetStateAction<TextEditSession | null>>;

export function DrawingLayerCanvasChrome(props: {
 canvasRef: RefObject<HTMLCanvasElement | null>;
 activeTool: Drawing["tool"];
 drawColor: string;
 cursorStyle: string;
 zoomToArea: (area: {left:number;top:number;right:number;bottom:number}) => void;
 textEditSession: TextEditSession | null;
 hoveredDrawingId: string | null;
 onEditText: (drawingId: string) => void;
 ctxMenu: DrawingMenuState | null;
 setCtxMenu: (state: DrawingMenuState | null) => void;
}) {
 const {canvasRef,activeTool,drawColor,cursorStyle,zoomToArea,textEditSession,
  hoveredDrawingId,onEditText,ctxMenu,setCtxMenu}=props;
 return <>
  <canvas ref={canvasRef} data-drawing-canvas className="absolute inset-0 h-full w-full"
   style={{cursor:cursorStyle,pointerEvents:"none",zIndex:5}} />
  <CursorModeOverlay activeTool={activeTool} color={drawColor} canvasRef={canvasRef}
   cursorStyle={cursorStyle} onZoomArea={zoomToArea} />
  {!textEditSession && <DrawingSettingsToolbar hoveredDrawingId={hoveredDrawingId} onEditText={onEditText} />}
  {ctxMenu && <DrawingContextMenu state={ctxMenu} onClose={()=>setCtxMenu(null)} />}
 </>;
}

export function DrawingLayerTextTargets(props: {
 targets: DrawingOverlayTargets;
 textEditSession: TextEditSession | null;
 setTextEditSession: SessionSetter;
 t: ReturnType<typeof useI18n>["t"];
 lineTextHintOwner: string | null;
}) {
 const {targets:target,textEditSession,setTextEditSession,t,lineTextHintOwner}=props;
 const shape=target.shapeLabelTarget;
 const trend=target.trendLineTextTarget;
 const axisPrice=target.axisPriceTextTarget;
 const axisTime=target.axisTimeTextTarget;
 const open=(drawing:Drawing,kind:"shape-center"|"line-midpoint"|"axis-price"|"axis-time")=>
  setTextEditSession(TextEditSession.attached(drawing,kind));
 return <>
  {shape && textEditSession?.editorKind!=="shape-center" && <button type="button" data-chart-ui
   aria-label={shape.drawing.text?t("drawing.editText"):t("drawing.addText")}
   title={shape.drawing.text?t("drawing.editText"):t("drawing.addText")}
   onPointerDown={(e)=>e.stopPropagation()}
   onClick={()=>open(shape.drawing,"shape-center")}
   className={shape.drawing.text?"absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-text":"absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-1 text-[12px] text-ink-muted hover:bg-terminal-hover/70 hover:text-ink"}
   style={{left:shape.x,top:shape.y,width:shape.drawing.text?Math.min(shape.width,160):undefined,
    height:shape.drawing.text?22:undefined,pointerEvents:"auto"}}>
   {!shape.drawing.text && <><Plus size={13}/>{t("drawing.addText")}</>}
  </button>}
  {trend && (!target.offsetBlankTextTarget || lineTextHintOwner===trend.drawing.id) &&
   textEditSession?.editorKind!=="line-midpoint" && <button type="button" data-chart-ui
    aria-label={trend.drawing.text?t("drawing.editText"):t("drawing.addText")}
    title={trend.drawing.text?t("drawing.editText"):t("drawing.addText")}
    onPointerDown={(e)=>e.stopPropagation()}
    onClick={()=>open(trend.drawing,"line-midpoint")}
    className="absolute z-10 flex cursor-text items-center justify-center gap-1 whitespace-nowrap"
    style={{left:trend.x,top:trend.y,
     width:trend.drawing.text?Math.max(72,Math.min(trend.drawing.text.length*7+24,220)):104,
     height:24,color:trend.drawing.textColor||trend.drawing.color,
     fontSize:trend.drawing.fontSize??12,
     transform:target.offsetBlankTextTarget
      ? `translate(-50%, -50%) rotate(${trend.angle}deg) translate(0px, -14px)`
      : `translate(-50%, -50%) rotate(${trend.angle}deg)`,
     pointerEvents:"auto",background:"transparent"}}>
    {target.offsetBlankTextTarget && <span aria-hidden="true" className="inline-flex items-center gap-1 opacity-50"><Plus size={12}/>{t("drawing.addText")}</span>}
   </button>}
  {axisPrice && textEditSession?.editorKind!=="axis-price" && <button type="button" data-chart-ui
   aria-label={axisPrice.drawing.text?t("drawing.editPriceLineText"):t("drawing.addPriceLineText")}
   title={axisPrice.drawing.text?t("drawing.editPriceLineText"):t("drawing.addPriceLineText")}
   onPointerDown={(e)=>e.stopPropagation()} onClick={()=>open(axisPrice.drawing,"axis-price")}
   className="absolute z-10 cursor-text"
   style={{left:axisPrice.x,top:axisPrice.y,width:axisPrice.width,height:axisPrice.height??20,
    transform:"translate(-50%, -50%)",pointerEvents:"auto",background:"transparent"}} />}
  {axisTime && textEditSession?.editorKind!=="axis-time" && <button type="button" data-chart-ui
   aria-label={axisTime.drawing.text?t("drawing.editTimeLineText"):t("drawing.addTimeLineText")}
   title={axisTime.drawing.text?t("drawing.editTimeLineText"):t("drawing.addTimeLineText")}
   onPointerDown={(e)=>e.stopPropagation()} onClick={()=>open(axisTime.drawing,"axis-time")}
   className="absolute z-10 cursor-text"
   style={{left:axisTime.x,top:axisTime.y,width:axisTime.width,height:axisTime.height??20,
    transform:"translate(-50%, -50%)",pointerEvents:"auto",background:"transparent"}} />}
 </>;
}

export function DrawingLayerTextEditors(props: {
 targets: DrawingOverlayTargets;
 textEditSession: TextEditSession | null;
 setTextEditSession: SessionSetter;
 applyTextEditOutcome: (outcome: TextEditOutcome) => void;
}) {
 const {targets:target,textEditSession:session,setTextEditSession,applyTextEditOutcome}=props;
 const draft=(text:string)=>setTextEditSession((current)=>current?.withDraft(text)??null);
 const save=(text:string)=>session && applyTextEditOutcome(session.finish(text));
 const cancel=()=>session && applyTextEditOutcome(session.cancel());
 const drawing=session?.drawing;
 return <>
  {session?.editorKind==="shape-center" && target.shapeTextEditorTarget && drawing && <TextEditor
   key={session.drawingId} initialText={session.initialText} x={target.shapeTextEditorTarget.x}
   y={shapeTextEditorY(target.shapeTextEditorTarget)}
   width={boundedTextEditorWidth(target.shapeTextEditorTarget.width-12,72)}
   fontSize={drawing.fontSize??14} fontWeight={drawing.bold?700:400} italic={drawing.italic}
   color={drawing.textColor||drawing.color} textAlign={drawing.textHAlign??"center"}
   onDraftChangeAction={draft} onSaveAction={save} onCancelAction={cancel}/>}
  {session?.editorKind==="line-midpoint" && target.trendLineTextEditorTarget && drawing && <TextEditor
   key={session.drawingId} initialText={session.initialText} x={target.trendLineTextEditorTarget.x}
   y={target.trendLineTextEditorTarget.y}
   width={boundedTextEditorWidth(target.trendLineTextEditorTarget.width,104)}
   angle={target.trendLineTextEditorTarget.angle} offsetY={-7}
   fontSize={drawing.fontSize??12} fontWeight={drawing.bold?700:400}
   italic={drawing.italic||!session.initialText.trim()}
   color={drawing.textColor||drawing.color}
   onDraftChangeAction={draft} onSaveAction={save} onCancelAction={cancel}/>}
  {session?.editorKind==="axis-price" && target.axisPriceTextEditorTarget && <TextEditor
   key={session.drawingId} initialText={session.initialText} x={target.axisPriceTextEditorTarget.x}
   y={target.axisPriceTextEditorTarget.y}
   width={boundedTextEditorWidth(target.axisPriceTextEditorTarget.width,36)}
   fontSize={11} fontWeight={600} color="#fff"
   onDraftChangeAction={draft} onSaveAction={save} onCancelAction={cancel}/>}
  {session?.editorKind==="axis-time" && target.axisTimeTextEditorTarget && <TextEditor
   key={session.drawingId} initialText={session.initialText} x={target.axisTimeTextEditorTarget.x}
   y={target.axisTimeTextEditorTarget.y}
   width={boundedTextEditorWidth(target.axisTimeTextEditorTarget.width,36)}
   fontSize={11} fontWeight={600} color="#fff"
   onDraftChangeAction={draft} onSaveAction={save} onCancelAction={cancel}/>}
  {session?.editorKind==="standalone" && session.screenPoint && drawing && <TextEditor
   key={session.drawingId} initialText={session.initialText}
   x={session.screenPoint.x+STANDALONE_TEXT_EDITOR_WIDTH/2} y={session.screenPoint.y}
   width={STANDALONE_TEXT_EDITOR_WIDTH} fontSize={drawing.fontSize??13}
   fontWeight={drawing.bold?700:400} italic={drawing.italic}
   color={drawing.textColor||drawing.color} textAlign={drawing.textHAlign??"left"} multiline
   onDraftChangeAction={draft} onSaveAction={save} onCancelAction={cancel}/>}
 </>;
}
