import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing, Point } from "../../src/types/drawing";
import {
  constrainPointTo45Degrees,
  extendedLineBodyHits,
  fullViewportBounds,
  horizontalBounds,
  horizontalLineBodyHits,
  horizontalRayBodyHits,
  horizontalRayBounds,
  moveHorizontalLine,
  moveHorizontalLineAnchor,
  moveVerticalLine,
  moveVerticalLineAnchor,
  rayBodyHits,
  twoPointAnchorHits,
  verticalBounds,
  verticalLineBodyHits,
  type Segment,
} from "../../src/components/chart/drawing/tools/plugins/lineGeometry";

const drawing: Drawing = {
  id: "line-test",
  tool: "ray",
  color: "#2962ff",
  lineWidth: 1.5,
  points: [],
};

test("ray body hit follows the first-to-second anchor direction", () => {
  const leftRay: Segment = {
    a: { x: 100, y: 100 },
    b: { x: 50, y: 100 },
  };

  assert.equal(rayBodyHits(drawing, leftRay, 20, 100).length, 1);
  assert.equal(rayBodyHits(drawing, leftRay, 150, 100).length, 0);
});

test("extended line body hit works on both sides of the anchors", () => {
  const segment: Segment = {
    a: { x: 80, y: 100 },
    b: { x: 120, y: 100 },
  };

  assert.equal(extendedLineBodyHits(drawing, segment, 20, 100).length, 1);
  assert.equal(extendedLineBodyHits(drawing, segment, 180, 100).length, 1);
});

test("horizontal ray only selects from its start point to the right", () => {
  const start = { x: 50, y: 40 };

  assert.equal(horizontalRayBodyHits(drawing, start, 80, 40).length, 1);
  assert.equal(horizontalRayBodyHits(drawing, start, 10, 40).length, 0);
});

test("line anchor hits preserve explicit endpoint anchor indices", () => {
  const segment: Segment = {
    a: { x: 10, y: 10 },
    b: { x: 100, y: 10 },
  };

  const first = twoPointAnchorHits(drawing, segment, 10, 10);
  const second = twoPointAnchorHits(drawing, segment, 100, 10);

  assert.equal(first[0].anchorIndex, 0);
  assert.equal(first[0].target, "p1");
  assert.equal(second[0].anchorIndex, 1);
  assert.equal(second[0].target, "p2");
});

test("horizontal and vertical line body moves preserve the grab offset", () => {
  const points: Point[] = [{ time: 1000, price: 100 }];

  assert.deepEqual(
    moveHorizontalLine(
      points,
      { time: 2000, price: 120 },
      { time: 1500, price: 110 },
    ),
    [{ time: 1000, price: 110 }],
  );
  assert.deepEqual(
    moveVerticalLine(
      points,
      { time: 2000, price: 120 },
      { time: 1500, price: 110 },
    ),
    [{ time: 1500, price: 100 }],
  );
});

test("horizontal and vertical line anchor moves snap to the pointer", () => {
  const points: Point[] = [{ time: 1000, price: 100 }];

  assert.deepEqual(moveHorizontalLineAnchor(points, { time: 2000, price: 120 }), [
    { time: 1000, price: 120 },
  ]);
  assert.deepEqual(moveVerticalLineAnchor(points, { time: 2000, price: 120 }), [
    { time: 2000, price: 100 },
  ]);
});

test("Shift constraint snaps trendline endpoints to visual 45-degree increments", () => {
  const anchor = { time: 0, price: 0 };
  const constrained = constrainPointTo45Degrees(anchor, { time: 10, price: 7 }, (value) => value, (value) => value);
  assert.ok(Math.abs(Math.abs(constrained.time) - Math.abs(constrained.price)) < 1e-10);
  const vertical = constrainPointTo45Degrees(anchor, { time: 1, price: 10 }, (value) => value, (value) => value);
  assert.ok(Math.abs(vertical.time) < 1e-10);
  assert.ok(Math.abs(vertical.price - Math.hypot(1, 10)) < 1e-10);
});

test("infinite line body hits work far outside the chart and bounds stay finite", () => {
  const horizontalSegment: Segment = { a: { x: 100, y: 100 }, b: { x: 200, y: 100 } };
  const ray: Segment = { a: { x: 100, y: 100 }, b: { x: 200, y: 100 } };
  const extended: Segment = { a: { x: 100, y: 100 }, b: { x: 200, y: 100 } };

  assert.equal(rayBodyHits(drawing, ray, 50000, 100).length, 1);
  assert.equal(extendedLineBodyHits(drawing, extended, -50000, 100).length, 1);
  assert.equal(extendedLineBodyHits(drawing, extended, 50000, 100).length, 1);
  assert.equal(horizontalLineBodyHits(drawing, 100, 100).length, 1);
  assert.equal(horizontalLineBodyHits(drawing, 100, 121).length, 0);
  assert.equal(verticalLineBodyHits(drawing, 200, 200).length, 1);
  assert.equal(verticalLineBodyHits(drawing, 200, 221).length, 0);
  assert.equal(horizontalSegment.a.x, 100);

  assert.deepEqual(horizontalBounds(120), { x: -50000, y: 100, w: 100000, h: 40 });
  assert.deepEqual(verticalBounds(120), { x: 100, y: -50000, w: 40, h: 100000 });
  assert.deepEqual(horizontalRayBounds({ x: 50, y: 40 }), { x: 30, y: 20, w: 100000, h: 40 });
  assert.deepEqual(fullViewportBounds(), { x: -50000, y: -50000, w: 100000, h: 100000 });
});
