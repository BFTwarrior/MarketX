import assert from "node:assert/strict";
import test from "node:test";
import { CHART_LAYOUT_DEFINITIONS, chartLayoutGeometry } from "../../src/components/chart/chartLayoutGeometry";
import { LAYOUT_GLYPH_ORDER, layoutGlyphDividers } from "../../src/components/toolbar/layoutGlyphGeometry";

test("pixel glyphs expose exactly the nineteen supported arrangements in reference order",()=>{
  assert.deepEqual([...LAYOUT_GLYPH_ORDER].sort(),Object.keys(CHART_LAYOUT_DEFINITIONS).sort());
  assert.deepEqual(LAYOUT_GLYPH_ORDER.slice(3,9),["three_columns","three_rows","three_left","three_right","three_bottom","three_top"]);
  assert.deepEqual(LAYOUT_GLYPH_ORDER.slice(9),["grid_2x2","four_rows","four_columns","four_left","four_right","four_top","four_bottom","four_left_pair","four_right_pair","four_rows_pair"]);
});

test("each glyph has one-pixel aligned separators and exactly as many open panes as its grid",()=>{
  for (const preset of LAYOUT_GLYPH_ORDER) {
    const dividers=layoutGlyphDividers(preset);
    for (const [x,y,width,height] of dividers) {
      assert.ok([x,y,width,height].every(Number.isInteger));
      assert.ok(x>=1&&y>=1&&x+width<=18&&y+height<=16,preset);
      assert.ok(width===1||height===1,preset);
    }
    const visited=new Set<string>();
    const blocked=(x:number,y:number)=>dividers.some(([left,top,width,height])=>x>=left&&x<left+width&&y>=top&&y<top+height);
    let regions=0;
    for(let x=1;x<18;x++) for(let y=1;y<16;y++) {
      if(blocked(x,y)||visited.has(`${x},${y}`)) continue;
      regions++;
      const queue:[[number,number]]|[number,number][]=[[x,y]];
      while(queue.length) {
        const [cx,cy]=queue.pop()!;
        const key=`${cx},${cy}`;
        if(cx<1||cx>=18||cy<1||cy>=16||blocked(cx,cy)||visited.has(key)) continue;
        visited.add(key);
        queue.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);
      }
    }
    assert.equal(regions,chartLayoutGeometry(preset).count,preset);
  }
});

test("mixed four-pane glyphs preserve the reference separator coordinates",()=>{
  assert.deepEqual(layoutGlyphDividers("four_left_pair"),[[5,1,1,15],[10,1,1,15],[11,8,7,1]]);
  assert.deepEqual(layoutGlyphDividers("four_right_pair"),[[8,1,1,15],[13,1,1,15],[1,8,7,1]]);
  assert.deepEqual(layoutGlyphDividers("four_rows_pair"),[[1,8,17,1],[1,12,17,1],[9,1,1,7]]);
});
