/** DrawingRendererLoop, the rAF-based render loop for drawing overlays. */
import { CanvasRenderLoop } from "./canvasRenderLoop";
import type { RenderLoop, RenderLoopDeps } from "./CanvasRendererTypes";

export { partitionStaticScene, type StaticScenePartition } from "./staticSceneCache";
export type { RenderLoop, RenderLoopDeps } from "./CanvasRendererTypes";

export function createRenderLoop(deps: RenderLoopDeps): RenderLoop {
  return new CanvasRenderLoop(deps).start();
}
