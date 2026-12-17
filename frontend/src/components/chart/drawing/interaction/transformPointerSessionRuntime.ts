import type { Drawing } from "@/types";
import type { DrawingLivePreviewContext } from "./drawingLivePreview";
import type { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import type { TransformPointerSessionOptions } from "./useTransformPointerSession";

type MutableValueRef<T> = { current: T };

export type TransformPointerSessionRuntime = TransformPointerSessionOptions & {
  canvas: HTMLCanvasElement;
  dragMoves: PointerFrameCoalescer<PointerEvent>;
  activeTransformPreviewTokenRef: MutableValueRef<string | null>;
  livePreviewContextRef: MutableValueRef<DrawingLivePreviewContext | null>;
  livePreviewOriginalsRef: MutableValueRef<Map<string, Drawing>>;
  resetTransformSession: () => void;
};
