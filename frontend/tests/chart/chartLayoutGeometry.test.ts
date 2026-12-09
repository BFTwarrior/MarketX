import assert from "node:assert/strict";
import test from "node:test";
import { CHART_LAYOUT_DEFINITIONS, chartLayoutGeometry, isKnownChartLayoutPreset, type ChartLayoutPreset } from "../../src/components/chart/chartLayoutGeometry";

test("nineteen compact presets cover only one, two, three and four charts",()=>{
  const counts=[0,0,0,0,0];
  for (const key of Object.keys(CHART_LAYOUT_DEFINITIONS) as ChartLayoutPreset[]) counts[chartLayoutGeometry(key).count]++;
  assert.deepEqual(counts,[0,1,2,6,10]);
  assert.equal(isKnownChartLayoutPreset("five_columns"),false);
  assert.equal(isKnownChartLayoutPreset("__proto__"),false);
});
test("persisted two-pane identifiers keep their existing direction and accurate Chinese labels",()=>{
  assert.equal(CHART_LAYOUT_DEFINITIONS.two_horizontal.label,"左右分栏");
  assert.equal(CHART_LAYOUT_DEFINITIONS.two_vertical.label,"上下分栏");
  assert.deepEqual(chartLayoutGeometry("two_horizontal"),{count:2,columns:2,rows:1,gridTemplateAreas:'"p0 p1"'});
  assert.deepEqual(chartLayoutGeometry("two_vertical"),{count:2,columns:1,rows:2,gridTemplateAreas:'"p0" "p1"'});
});
test("each chart occupies one rectangle without overlap or missing cells",()=>{
  for (const [key,{cells}] of Object.entries(CHART_LAYOUT_DEFINITIONS)) {
    const {count,columns,rows}=chartLayoutGeometry(key as ChartLayoutPreset);
    for(let slot=0;slot<count;slot++) {
      const positions=cells.flatMap((row,y)=>row.flatMap((value,x)=>value===slot?[{x,y}]:[]));
      assert.ok(positions.length>0);
      const xs=positions.map(p=>p.x),ys=positions.map(p=>p.y);
      assert.equal(positions.length,(Math.max(...xs)-Math.min(...xs)+1)*(Math.max(...ys)-Math.min(...ys)+1),key);
    }
    assert.equal(cells.flat().length,columns*rows);
  }
});

test("four-pane mixed arrangements match the reference left pair, right pair and stacked rows",()=>{
  assert.deepEqual(CHART_LAYOUT_DEFINITIONS.four_left_pair.cells,[[0,1,2,2],[0,1,3,3]]);
  assert.deepEqual(CHART_LAYOUT_DEFINITIONS.four_right_pair.cells,[[0,0,2,3],[1,1,2,3]]);
  assert.deepEqual(CHART_LAYOUT_DEFINITIONS.four_rows_pair.cells,[[0,1],[0,1],[2,2],[3,3]]);
});
