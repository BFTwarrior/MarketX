import type { Drawing } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import { TOL, distToSegment } from "../ToolRegistry";
import { handle } from "./shared";
import type { Segment } from "./lineGeometry";

export type XY = { x: number; y: number };
export const snapshot = (d: Drawing) => d.dataSnapshot?.samples ?? [];
export const boxOf = (points: readonly XY[]) => points.length ? { x: Math.min(...points.map(p=>p.x))-TOL, y: Math.min(...points.map(p=>p.y))-TOL, w: Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x))+TOL*2, h: Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))+TOL*2 } : null;
export const bodyHits = (d:Drawing, points:readonly XY[], px:number, py:number):HitResult[] => {
  let distance=Infinity; for(let i=1;i<points.length;i++) distance=Math.min(distance,distToSegment(px,py,points[i-1].x,points[i-1].y,points[i].x,points[i].y));
  return distance<=TOL?[{drawing:d,target:"body",distance}]:[];
};
export const anchorHits=(d:Drawing,px:number,py:number,toX:HitTestProjector,toY:HitTestProjector):HitResult[]=>d.points.flatMap((point,index)=>{const x=toX(point.time),y=toY(point.price);if(x==null||y==null)return[];const distance=Math.hypot(px-x,py-y);return distance<=24?[{drawing:d,target:index===0?"p1":index===1?"p2":"body",anchorIndex:index,distance} as HitResult]:[];});
export function mappedSeries(
  d: Drawing,
  values: readonly number[],
  toX: HitTestProjector,
  toY: HitTestProjector,
  onePoint = false,
  timeDomain: "snapshot" | "current-anchor-range" = "snapshot",
): XY[] {
  const data = snapshot(d);
  if (!data.length || !d.points[0]) return [];
  const start = d.points[0].time;
  const end = onePoint
    ? start + Math.max(1, data[data.length - 1].time - data[0].time)
    : (d.points[1]?.time ?? start);
  return values.flatMap((value, index) => {
    const ratio = values.length === 1 ? 0 : index / (values.length - 1);
    const time = timeDomain === "current-anchor-range" && d.points[1]
      // Regression values are ordered chronologically, while anchors retain
      // creation order. Project the values over the *current* chronological
      // anchor range so coordinate edits and handle drags move/resize the
      // rendered channel without reversing its source-series slope when the
      // drawing was created right-to-left.
      ? Math.min(start, end) + Math.abs(end - start) * ratio
      // Anchored data tools keep their sample epochs (with interpolation only
      // as a compatibility fallback for historical mismatched payloads).
      : (data[index]?.time ?? start + (end - start) * ratio);
    const x = toX(time);
    const y = toY(value);
    return x == null || y == null ? [] : [{ x, y }];
  });
}

export function drawPath(g: CanvasRenderingContext2D, points: readonly XY[]) {
  if (!points.length) return;
  g.beginPath();
  g.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) g.lineTo(point.x, point.y);
  g.stroke();
}

export function anchors(
  g: CanvasRenderingContext2D,
  d: Drawing,
  proj: Projector,
  selected: boolean,
) {
  if (!selected) return;
  for (const point of d.points) {
    const x = proj.toX(point.time);
    const y = proj.toY(point.price);
    if (x != null && y != null) handle(g, x, y, d.color);
  }
}

export function segmentFrom(points: readonly XY[]): Segment | null {
  if (points.length < 2) return null;
  return { a: points[0], b: points[points.length - 1] };
}
