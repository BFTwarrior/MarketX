/** Phase 8 Wave A channel variants sharing explicit multi-anchor geometry. */
import type { Drawing } from "@/types";
import type { Projector } from "../../drawingRenderer";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import { TOL, defaultMovePoints, distToSegment, registerTool, type DrawingToolPlugin } from "../ToolRegistry";
import { handle, line, renderLineText } from "./shared";
import { fullViewportBounds, projectPoint, type Segment } from "./lineGeometry";
import { extendChannelSegment } from "./channelGeometry";
import { polygonBodyHits } from "./shapeGeometry";

function point(d: Drawing, index: number, toX: HitTestProjector, toY: HitTestProjector) {
  return d.points[index] ? projectPoint(d.points[index], toX, toY) : null;
}

function segmentHit(d: Drawing, segments: Segment[], px: number, py: number): HitResult[] {
  const distance = Math.min(...segments.map((s) => distToSegment(px, py, s.a.x, s.a.y, s.b.x, s.b.y)));
  return distance < TOL ? [{ drawing: d, target: "body", distance }] : [];
}

function boxOf(segments: Segment[]) {
  const points = segments.flatMap((s) => [s.a, s.b]);
  const xs = points.map((p) => p.x); const ys = points.map((p) => p.y);
  const left = Math.min(...xs); const right = Math.max(...xs);
  const top = Math.min(...ys); const bottom = Math.max(...ys);
  return { x: left - TOL, y: top - TOL, w: right - left + TOL * 2, h: bottom - top + TOL * 2 };
}

const flatTopBottom: DrawingToolPlugin = {
  tool: "flatTopBottom", minPoints: 3, maxPoints: 3,
  // TradingView shows four handles on this tool (captured from the live toolbar
  // glyph): both ends of the sloped line plus the same two time positions on
  // the horizontal level. The level itself is still stored as one anchor.
  render(g: CanvasRenderingContext2D, d: Drawing, proj: Projector, selected: boolean) {
    const a = point(d, 0, proj.toX, proj.toY);
    const b = point(d, 1, proj.toX, proj.toY);
    const c = point(d, 2, proj.toX, proj.toY);
    if (!a || !b || !c) return;
    const flatA = { x: a.x, y: c.y };
    const flatB = { x: b.x, y: c.y };
    const top = extendChannelSegment({ a, b }, d.extend);
    const bottom = extendChannelSegment({ a: flatA, b: flatB }, d.extend);
    g.save();
    if (d.channelBackground !== false && d.fillColor !== "transparent") {
      g.fillStyle = d.fillColor || d.color;
      g.globalAlpha = d.opacity ?? 0.2;
      g.beginPath();
      g.moveTo(top.a.x, top.a.y);
      g.lineTo(top.b.x, top.b.y);
      g.lineTo(bottom.b.x, bottom.b.y);
      g.lineTo(bottom.a.x, bottom.a.y);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    }
    line(g, top.a.x, top.a.y, top.b.x, top.b.y);
    line(g, bottom.a.x, bottom.a.y, bottom.b.x, bottom.b.y);
    renderLineText(g, d, a.x, a.y, b.x, b.y, selected, proj.language);
    if (selected) {
      handle(g, a.x, a.y, d.color);
      handle(g, b.x, b.y, d.color);
      handle(g, flatA.x, flatA.y, d.color);
      handle(g, flatB.x, flatB.y, d.color);
    }
    g.restore();
  },
  hitTest(d, px, py, toX, toY) {
    const a = point(d, 0, toX, toY), b = point(d, 1, toX, toY), c = point(d, 2, toX, toY);
    if (!a || !b || !c) return [];
    const flatA = { x: a.x, y: c.y };
    const flatB = { x: b.x, y: c.y };
    const top = extendChannelSegment({ a, b }, d.extend);
    const bottom = extendChannelSegment({ a: flatA, b: flatB }, d.extend);
    const anchors: HitResult[] = [];
    const push = (pt: { x: number; y: number }, target: HitResult["target"], anchorIndex: number) => {
      const distance = Math.hypot(px - pt.x, py - pt.y);
      if (distance <= 24) anchors.push({ drawing: d, target, anchorIndex, distance });
    };
    push(a, "p1", 0);
    push(b, "p2", 1);
    push(flatA, "p3", 2);
    push(flatB, "p3", 3);
    const filled = d.channelBackground !== false && d.fillColor !== "transparent" && (d.opacity ?? 0.2) > 0;
    const body = filled
      ? polygonBodyHits(d, [top.a, top.b, bottom.b, bottom.a], px, py)
      : segmentHit(d, [top, bottom], px, py);
    return [...anchors, ...body];
  },
  getAnchors(d, toX, toY) {
    const a = point(d, 0, toX, toY), b = point(d, 1, toX, toY), c = point(d, 2, toX, toY);
    if (!a || !b || !c) return [];
    return [
      { index: 0, x: a.x, y: a.y, target: "p1" },
      { index: 1, x: b.x, y: b.y, target: "p2" },
      { index: 2, x: a.x, y: c.y, target: "p3" },
      // Virtual handle: the right end of the horizontal level shares the stored
      // level anchor, so dragging it only changes the flat price.
      { index: 3, x: b.x, y: c.y, target: "p3" },
    ];
  },
  moveAnchor(origPoints, index, pointer) {
    const next = origPoints.map((pt) => ({ ...pt }));
    if (index === 3) {
      if (next[2]) next[2] = { time: next[2].time, price: pointer.price };
      return next;
    }
    if (index >= 0 && index < next.length) {
      next[index] = { time: pointer.time, price: pointer.price };
    }
    return next;
  },
  movePoints: defaultMovePoints,
  boundingBox(d, toX, toY) {
    if (d.extend && d.extend !== "none") return fullViewportBounds();
    const a = point(d, 0, toX, toY), b = point(d, 1, toX, toY), c = point(d, 2, toX, toY);
    if (!a || !b || !c) return null;
    return boxOf([{ a, b }, { a: { x: a.x, y: c.y }, b: { x: b.x, y: c.y } }]);
  },
};

const disjointChannel: DrawingToolPlugin = {
  tool: "disjointChannel", minPoints: 4, maxPoints: 4,
  render(g,d,proj,selected){
    const p=d.points.map((_,i)=>point(d,i,proj.toX,proj.toY));
    if(p.some((v)=>!v))return;
    const [a,b,c,e]=p as NonNullable<(typeof p)[number]>[];
    const top = extendChannelSegment({ a, b }, d.extend);
    const bottom = extendChannelSegment({ a: c, b: e }, d.extend);
    g.save();
    if(d.channelBackground !== false && d.fillColor!=="transparent"){
      g.fillStyle=d.fillColor||d.color;
      g.globalAlpha=d.opacity??0.12;
      g.beginPath();
      g.moveTo(top.a.x,top.a.y);
      g.lineTo(top.b.x,top.b.y);
      g.lineTo(bottom.b.x,bottom.b.y);
      g.lineTo(bottom.a.x,bottom.a.y);
      g.closePath();
      g.fill();
      g.globalAlpha=1;
    }
    line(g,top.a.x,top.a.y,top.b.x,top.b.y);
    line(g,bottom.a.x,bottom.a.y,bottom.b.x,bottom.b.y);
    renderLineText(g,d,a.x,a.y,b.x,b.y, selected, proj.language);
    if(selected)[a,b,c,e].forEach((v)=>handle(g,v.x,v.y,d.color));
    g.restore();
  },
  hitTest(d,px,py,toX,toY){
    const p=d.points.map((_,i)=>point(d,i,toX,toY));
    if(p.some((v)=>!v))return[];
    const [a,b,c,e]=p as NonNullable<(typeof p)[number]>[];
    const top = extendChannelSegment({ a, b }, d.extend);
    const bottom = extendChannelSegment({ a: c, b: e }, d.extend);
    const anchors:HitResult[]=d.points.flatMap((_,i)=>{const v=[a,b,c,e][i];const distance=Math.hypot(px-v.x,py-v.y);return distance<=24?[{drawing:d,target:(i===0?"p1":i===1?"p2":"p0") as HitResult["target"],anchorIndex:i,distance}]:[];});
    const filled=d.channelBackground !== false && d.fillColor!=="transparent"&&(d.opacity??0.12)>0;
    const body=filled?polygonBodyHits(d,[top.a,top.b,bottom.b,bottom.a],px,py):segmentHit(d,[top,bottom],px,py);
    return [...anchors,...body];
  },
  movePoints:defaultMovePoints,
  boundingBox(d,toX,toY){
    if (d.extend && d.extend !== "none") return fullViewportBounds();
    const p=d.points.map((_,i)=>point(d,i,toX,toY));
    return p.some((v)=>!v)?null:boxOf([{a:p[0]!,b:p[1]!},{a:p[2]!,b:p[3]!}]);
  },
};

registerTool(flatTopBottom);
registerTool(disjointChannel);
