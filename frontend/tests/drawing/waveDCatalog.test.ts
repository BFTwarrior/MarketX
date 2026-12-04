import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawing, DrawingDataSample } from "../../src/types/drawing";
import { anchoredVwap, regressionChannel, volumeProfile } from "../../src/components/chart/drawing/data/dataDrivenGeometry";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import { getDrawingToolManifestEntry } from "../../src/types/drawingToolManifest";
import { ghostFeedCandleGeometry, normalizedPattern, projectRegressionTrendGeometry } from "../../src/components/chart/drawing/tools/plugins/DataDrivenTools";
import "../../src/components/chart/drawing/tools/plugins/ProjectionRichTools";

const TOOLS=["anchoredVWAP","fixedVolumeProfile","anchoredVolumeProfile","regressionTrend","barsPattern","ghostFeed","forecast","sector","table","image","socialEmbed"] as const;
const samples:DrawingDataSample[]=[{time:100,open:10,high:13,low:9,close:12,volume:10},{time:160,open:12,high:15,low:11,close:14,volume:20},{time:220,open:14,high:15,low:10,close:11,volume:30}];
function fixture(tool:Drawing["tool"]):Drawing{const definition=getDrawingToolManifestEntry(tool);return{id:`wave-d-${tool}`,tool,color:"#2962ff",lineWidth:2,fillColor:"#2962ff",opacity:.2,points:[{time:100,price:12},{time:220,price:20},{time:260,price:8}].slice(0,definition.maxPoints??definition.minPoints),dataSnapshot:{version:1,symbol:"TEST",capturedAt:1,samples},content:tool==="table"?{kind:"table",cells:[["A","B"],["1","2"]]}:tool==="image"?{kind:"image",alt:"Chart"}:tool==="socialEmbed"?{kind:"social",sourceUrl:"https://x.com/test/status/1"}:undefined,text:tool==="socialEmbed"?"https://x.com/test/status/1":undefined};}
function context(texts: string[] = []){const target:Record<string,unknown>={canvas:{width:800,height:600},measureText:(text:string)=>({width:text.length*7}),fillText:(text:string)=>texts.push(text)};return new Proxy(target,{get(o,p){if(p in o)return o[p as string];return()=>undefined;},set(o,p,v){o[p as string]=v;return true;}}) as unknown as CanvasRenderingContext2D;}
const projector={toX:(v:number)=>v,toY:(v:number)=>v,width:800,height:600};

test("Wave D adapters render, bound, anchor, move, hit-test, and serialize",()=>{for(const tool of TOOLS){const adapter=getTool(tool);assert.ok(adapter,tool);const drawing=fixture(tool);const definition=getDrawingToolManifestEntry(tool);assert.doesNotThrow(()=>adapter.render(context(),drawing,projector,true),tool);const b=adapter.boundingBox(drawing,projector.toX,projector.toY);assert.ok(b,`${tool} bounds`);assert.ok([b.x,b.y,b.w,b.h].every(Number.isFinite),tool);const anchors=adapter.getAnchors(drawing,projector.toX,projector.toY);if(definition.handleProfile==="raw-points"){assert.equal(anchors.length,drawing.points.length);}else{assert.equal(anchors.length,4,`${tool} virtual handles`);}assert.equal(adapter.move(drawing.points,{time:2,price:2},{time:1,price:1}).length,drawing.points.length);assert.doesNotThrow(()=>JSON.parse(JSON.stringify(drawing)));}}
);

test("data geometry calculates cumulative VWAP, regression, and volume conservation",()=>{
  const vwap=anchoredVwap(samples);assert.equal(vwap.length,3);assert.ok(vwap[1].value>vwap[0].value);
  const perfect=samples.map((sample,index)=>({...sample,close:10+index*2}));const regression=regressionChannel(perfect);assert.equal(regression.slope,2);assert.ok(Math.abs(regression.correlation-1)<1e-10);assert.ok(regression.deviation<1e-10);
  const profile=volumeProfile(samples,6);assert.equal(profile.reduce((sum,bin)=>sum+bin.volume,0),60);assert.equal(profile.reduce((sum,bin)=>sum+bin.upVolume+bin.downVolume,0),60);
});

test("Anchored VWAP source changes the volume-weighted price series",()=>{
  const open=anchoredVwap(samples,"open");
  const close=anchoredVwap(samples,"close");
  assert.equal(open.at(-1)?.value,760/60);
  assert.equal(close.at(-1)?.value,730/60);
  assert.equal(anchoredVwap(samples).at(-1)?.value,740/60,"default source remains HLC3");
});

test("Anchored VWAP Show price draws its latest source value on the price axis",()=>{
  const labels:string[]=[];
  const drawing:Drawing={
    ...fixture("anchoredVWAP"),
    anchoredVwapSource:"open",
    showPriceLabels:true,
  };
  getTool("anchoredVWAP")!.render(
    context(labels),
    drawing,
    {...projector,toY:(price:number)=>600-price,market:{symbol:"TEST",candles:samples,pricePrecision:2}},
    false,
  );
  assert.ok(labels.includes((760/60).toFixed(2)),"price-axis label shows the latest source-based VWAP value");

  const hiddenLabels:string[]=[];
  getTool("anchoredVWAP")!.render(
    context(hiddenLabels),
    {...drawing,showPriceLabels:false},
    {...projector,toY:(price:number)=>600-price,market:{symbol:"TEST",candles:samples,pricePrecision:2}},
    false,
  );
  assert.equal(hiddenLabels.includes((760/60).toFixed(2)),false,"disabled Show price omits the price-axis label");
});

test("Anchored VWAP can project TradingView standard-deviation bands",async()=>{
  const calculateBands=(await import("../../src/components/chart/drawing/data/dataDrivenGeometry.js") as unknown as {
    anchoredVwapBands?: (bars:readonly DrawingDataSample[],multiplier?:number)=>Array<{value:number;upper:number;lower:number}>;
  }).anchoredVwapBands;
  assert.equal(typeof calculateBands,"function","Anchored VWAP exposes its standard-deviation bands");
  const bars:DrawingDataSample[]=[
    {time:1,open:2,high:3,low:1,close:2,volume:1},
    {time:2,open:5,high:6,low:4,close:5,volume:1},
  ];
  assert.deepEqual(calculateBands!(bars),[
    {time:1,value:2,upper:2,lower:2},
    {time:2,value:3.5,upper:4.25,lower:2.75},
  ]);
});

test("Anchored VWAP band paths participate in hit testing and bounds",()=>{
  const bars:DrawingDataSample[]=[
    {time:1,open:2,high:3,low:1,close:2,volume:1},
    {time:2,open:5,high:6,low:4,close:5,volume:1},
  ];
  const drawing:Drawing={
    ...fixture("anchoredVWAP"),
    points:[{time:1,price:2}],
    dataSnapshot:{version:1,symbol:"TEST",capturedAt:1,samples:bars},
  };
  const adapter=getTool("anchoredVWAP")!;
  const bandProjector={toX:(value:number)=>value*10,toY:(value:number)=>value*100,width:800,height:600};
  const upperBandHit=adapter.hitTest(drawing,20,425,bandProjector.toX,bandProjector.toY)
    .some((hit)=>hit.target==="body");
  assert.equal(upperBandHit,true,"visible upper band is selectable as part of its drawing");
  const withBands=adapter.boundingBox(drawing,bandProjector.toX,bandProjector.toY)!;
  const withoutBands=adapter.boundingBox({...drawing,anchoredVwapCalculateBands:false},bandProjector.toX,bandProjector.toY)!;
  assert.ok(withBands.y+withBands.h>withoutBands.y+withoutBands.h,"bounds include enabled deviation bands");
  assert.equal(
    adapter.hitTest({...drawing,anchoredVwapCalculateBands:false},20,425,bandProjector.toX,bandProjector.toY)
      .some((hit)=>hit.target==="body"),
    false,
    "disabled deviation bands are omitted from hit testing",
  );
});

test("Wave D manifest distinguishes data snapshots and safe rich content",()=>{
  assert.equal(getDrawingToolManifestEntry("anchoredVWAP").dataSnapshot,"anchor-to-latest");
  assert.equal(getDrawingToolManifestEntry("regressionTrend").dataSnapshot,"between-anchors");
  assert.equal(getDrawingToolManifestEntry("table").contentKind,"table");
  assert.equal(getDrawingToolManifestEntry("socialEmbed").overlayExtension,"text-editor");
});

test("Regression hit testing and bounds include both deviation channels",()=>{
  const regressionSamples:DrawingDataSample[]=[
    {time:100,open:0,high:1,low:-1,close:0,volume:1},
    {time:160,open:100,high:101,low:99,close:100,volume:1},
    {time:220,open:0,high:1,low:-1,close:0,volume:1},
  ];
  const drawing:Drawing={...fixture("regressionTrend"),points:[{time:100,price:0},{time:220,price:0}],dataSnapshot:{version:1,symbol:"TEST",capturedAt:1,samples:regressionSamples}};
  const regression=regressionChannel(regressionSamples);
  const upperMiddle=regression.values[1]+regression.deviation*2;
  const adapter=getTool("regressionTrend")!;
  assert.ok(adapter.hitTest(drawing,160,upperMiddle,projector.toX,projector.toY).some((hit)=>hit.target==="body"),"rendered upper channel must be selectable");
  const bounds=adapter.boundingBox(drawing,projector.toX,projector.toY)!;
  assert.ok(bounds.y<=Math.min(...regression.values.map((value)=>value-regression.deviation*2)),"bounds must contain lower channel");
  assert.ok(bounds.y+bounds.h>=Math.max(...regression.values.map((value)=>value+regression.deviation*2)),"bounds must contain upper channel");
});

test("Regression projects source values over edited anchors without reversing right-to-left drawings",()=>{
  const regressionSamples:DrawingDataSample[]=[
    {time:100,open:10,high:10,low:10,close:10,volume:1},
    {time:160,open:12,high:12,low:12,close:12,volume:1},
    {time:220,open:14,high:14,low:14,close:14,volume:1},
  ];
  const moved:Drawing={
    ...fixture("regressionTrend"),
    points:[{time:400,price:999},{time:700,price:-999}],
    dataSnapshot:{version:1,symbol:"TEST",capturedAt:1,samples:regressionSamples},
  };
  const source=regressionChannel(regressionSamples).values;
  const forward=projectRegressionTrendGeometry(moved,projector.toX,projector.toY);
  assert.deepEqual(forward.base,{a:{x:400,y:source[0]},b:{x:700,y:source.at(-1)!}});
  assert.deepEqual(forward.anchorPoints,[forward.base!.a,forward.base!.b]);

  const reversed:Drawing={...moved,points:[{time:700,price:123},{time:400,price:456}]};
  const backward=projectRegressionTrendGeometry(reversed,projector.toX,projector.toY);
  assert.deepEqual(backward.base,forward.base,"source slope stays chronological");
  assert.deepEqual(
    backward.anchorPoints,
    [backward.base!.b,backward.base!.a],
    "p1/p2 handles stay attached to their creation-order anchors",
  );
  const p1Hit=getTool("regressionTrend")!
    .hitTest(reversed,700,source.at(-1)!,projector.toX,projector.toY)
    .find((hit)=>hit.anchorIndex===0);
  assert.equal(p1Hit?.target,"p1");
});

test("Bars Pattern hit testing follows rendered wicks and bodies, not an invisible close path",()=>{
  const barSamples:DrawingDataSample[]=[
    {time:100,open:2,high:10,low:0,close:8,volume:1},
    {time:160,open:8,high:10,low:0,close:2,volume:1},
  ];
  const drawing:Drawing={...fixture("barsPattern"),points:[{time:100,price:100},{time:200,price:200}],dataSnapshot:{version:1,symbol:"TEST",capturedAt:1,samples:barSamples}};
  const adapter=getTool("barsPattern")!;
  assert.ok(adapter.hitTest(drawing,100,150,projector.toX,projector.toY).some((hit)=>hit.target==="body"),"visible wick must be selectable");
  assert.equal(adapter.hitTest(drawing,150,150,projector.toX,projector.toY).some((hit)=>hit.target==="body"),false,"invisible close-to-close diagonal must not be selectable");
});

test("Position Forecast uses two price/time anchors and renders a selectable projection line",()=>{
  const adapter=getTool("forecast")!;
  const drawing=fixture("forecast");
  drawing.points=[
    {time:100,price:100},
    {time:300,price:100},
  ];

  assert.equal(adapter.minPoints,2,"TradingView Position Forecast has source and target points");
  assert.ok(
    adapter.hitTest(drawing,240,100,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    "the visible forecast line must be selectable",
  );
  assert.equal(
    adapter.hitTest(drawing,140,180,projector.toX,projector.toY).length,
    0,
    "points away from the forecast line must miss",
  );
  assert.ok(
    adapter.hitTest(drawing,100,84,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    "source price label is part of the forecast hit area",
  );
  assert.equal(
    adapter.hitTest(drawing,345,116,projector.toX,projector.toY).length,
    0,
    "an unavailable result label does not create an invisible hit area",
  );
  const bounds=adapter.boundingBox(drawing,projector.toX,projector.toY)!;
  for(const point of [{x:100,y:100},{x:300,y:100},{x:100,y:74},{x:300,y:126}]){
    assert.ok(
      point.x>=bounds.x&&point.x<=bounds.x+bounds.w
        &&point.y>=bounds.y&&point.y<=bounds.y+bounds.h,
      `bounds contain forecast endpoint ${JSON.stringify(point)}`,
    );
  }
  assert.deepEqual(adapter.getAnchors(drawing,projector.toX,projector.toY),[
    {index:0,x:100,y:100,target:"p1"},
    {index:1,x:300,y:100,target:"p2"},
  ]);

  const labels:string[]=[];
  const fillColors:string[]=[];
  let fillStyle="";
  const resultDrawing={
    ...drawing,
    points:[{time:100,price:100},{time:300,price:110}],
  };
  const renderContext={
    save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},setLineDash(){},
    measureText:(text:string)=>({width:text.length*7}),
    fillRect(){fillColors.push(fillStyle);},strokeRect(){},
    fillText:(text:string)=>labels.push(text),
    set strokeStyle(value:string){},set lineWidth(value:number){},set globalAlpha(value:number){},
    set font(value:string){},set textAlign(value:CanvasTextAlign){},set textBaseline(value:CanvasTextBaseline){},
    set fillStyle(value:string){fillStyle=value;},
    get fillStyle(){return fillStyle;},
  } as unknown as CanvasRenderingContext2D;
  adapter.render(renderContext,resultDrawing,{
    ...projector,
    language:"en",
    market:{symbol:"TEST",tickSize:0.01,pricePrecision:2,candles:[
      {time:100,close:100,high:100,low:100},
      {time:250,close:110,high:110,low:99},
    ]},
  },false);
  assert.deepEqual(labels,["100","110","Success"]);
  assert.ok(fillColors.includes("#4caf50"),"success styling is used by the rendered result label");

  labels.length=0;
  fillColors.length=0;
  adapter.render(renderContext,resultDrawing,{
    ...projector,
    language:"en",
    market:{symbol:"TEST",tickSize:0.01,pricePrecision:2,candles:[
      {time:100,close:100,high:100,low:100},
      {time:300,close:105,high:105,low:95},
    ]},
  },false);
  assert.equal(labels.at(-1),"Failure");
  assert.ok(fillColors.includes("#F23645"),"failure styling is used after the forecast window expires");

  labels.length=0;
  adapter.render(renderContext,resultDrawing,{
    ...projector,
    language:"en",
    market:{symbol:"TEST",tickSize:0.01,pricePrecision:2,candles:[
      {time:100,close:100,high:100,low:100},
      {time:250,close:105,high:105,low:95},
    ]},
  },false);
  assert.deepEqual(labels,["100","110"],"an unfinished forecast has no result label");
});

test("Sector hit-testing and bounds follow its rendered angular sweep",()=>{
  const adapter=getTool("sector")!;
  const drawing=fixture("sector");
  drawing.points=[
    {time:300,price:300},
    {time:400,price:300},
    {time:280,price:320},
  ];

  assert.ok(
    adapter.hitTest(drawing,300,350,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    "a visible point in the filled sector must hit",
  );
  const opposite={x:300,y:250};
  assert.equal(
    adapter.hitTest(drawing,opposite.x,opposite.y,projector.toX,projector.toY).length,
    0,
    "a same-radius point outside the angular sweep must miss",
  );
  const transparent={...drawing,fillColor:"transparent"};
  assert.equal(
    adapter.hitTest(transparent,300,350,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    false,
    "a transparent sector interior must not be selectable away from its outline",
  );

  const bounds=adapter.boundingBox(drawing,projector.toX,projector.toY)!;
  const renderedExtrema=[
    {x:400,y:300},
    {x:300,y:400},
    {x:300-Math.SQRT1_2*100,y:300+Math.SQRT1_2*100},
    {x:280,y:320},
  ];
  for(const point of renderedExtrema){
    assert.ok(
      point.x>=bounds.x&&point.x<=bounds.x+bounds.w
        &&point.y>=bounds.y&&point.y<=bounds.y+bounds.h,
      `bounds contain rendered sector extremum ${JSON.stringify(point)}`,
    );
  }
  assert.ok(opposite.y<bounds.y,"sector bounds must exclude the opposite arc");
  assert.deepEqual(
    adapter.getAnchors(drawing,projector.toX,projector.toY)[2],
    {index:2,x:280,y:320,target:"p3"},
  );
});

test("Social Embed hit testing and bounds follow the rendered card width",()=>{
  const adapter=getTool("socialEmbed")!;
  const drawing:Drawing={...fixture("socialEmbed"),text:"x",points:[{time:100,price:100}]};
  assert.ok(
    adapter.hitTest(drawing,200,100,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    "the visible card interior must be selectable",
  );
  assert.equal(
    adapter.hitTest(drawing,320,100,projector.toX,projector.toY)
      .some((hit)=>hit.target==="body"),
    false,
    "space beyond the rendered minimum-width card must not be selectable",
  );
  const bounds=adapter.boundingBox(drawing,projector.toX,projector.toY)!;
  assert.ok(bounds.x<=100&&bounds.x+bounds.w>=288,"bounds contain anchor and 180px card");
  assert.ok(bounds.x+bounds.w<320,"bounds do not retain the old hard-coded 360px hit width");
});

test("Bars Pattern mirrors sample order horizontally and flips prices vertically",()=>{
  const source=fixture("barsPattern");
  const normal=normalizedPattern(source,projector.toX,projector.toY);
  assert.equal(normal[0].x,100);
  assert.equal(normal.at(-1)?.x,220);
  assert.ok(normal[0].high<normal[0].low);

  const mirrored=normalizedPattern({...source,barsPatternMirrored:true},projector.toX,projector.toY);
  assert.equal(mirrored[0].x,220);
  assert.equal(mirrored.at(-1)?.x,100);

  const flipped=normalizedPattern({...source,barsPatternFlipped:true},projector.toX,projector.toY);
  assert.ok(flipped[0].high>flipped[0].low);
});

test("Bars Pattern renders all seven TradingView modes with their matching data",()=>{
  const strokes:number[][]=[];
  const path:number[]=[];
  const context={
    save(){},restore(){},beginPath(){path.length=0;},
    moveTo(x:number,y:number){path.push(x,y);},
    lineTo(x:number,y:number){path.push(x,y);},
    stroke(){strokes.push([...path]);},setLineDash(){},
    strokeStyle:"",lineWidth:1,globalAlpha:1,
  } as unknown as CanvasRenderingContext2D;
  const adapter=getTool("barsPattern")!;
  const source=fixture("barsPattern");

  adapter.render(context,source,projector,false);
  assert.equal(strokes.length,samples.length,"mode 0 renders HL bars");
  strokes.length=0;
  adapter.render(context,{...source,barsPatternMode:2},projector,false);
  assert.equal(strokes.length,samples.length*3,"mode 2 renders HL plus open and close ticks");

  const sourceByMode={1:"close",3:"open",4:"high",5:"low",6:"hl2"} as const;
  for(const [mode,field] of Object.entries(sourceByMode)){
    strokes.length=0;
    adapter.render(context,{...source,barsPatternMode:Number(mode) as 1|3|4|5|6},projector,false);
    const point=normalizedPattern(source,projector.toX,projector.toY)[0];
    assert.equal(strokes.length,1,`mode ${mode} draws a continuous line`);
    assert.equal(strokes[0][1],point[field],`mode ${mode} uses ${field}`);
  }
});

test("Ghost Feed inputs change projected candle range and spacing",()=>{
  const drawing=fixture("ghostFeed");
  const base=ghostFeedCandleGeometry(drawing,projector);
  assert.equal(base.length,samples.length);
  assert.ok(Math.abs(
    base.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)/base.length-
    normalizedPattern(drawing,projector.toX,projector.toY).reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)/base.length,
  )<1e-8,"legacy snapshots preserve their captured average candle range at the official default");
  const wider=ghostFeedCandleGeometry({...drawing,ghostFeedAverageHL:40},projector);
  assert.ok(wider.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)>
    base.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0),"Avg HL increases average candle height");
  const widerGaps=ghostFeedCandleGeometry({...drawing,ghostFeedVariance:100},projector);
  assert.ok(widerGaps[0].bodyWidth<wider[0].bodyWidth,"Variance increases spacing and narrows bodies");
  const malformedTick=ghostFeedCandleGeometry({...drawing,dataSnapshot:{...drawing.dataSnapshot!,tickSize:0}},projector);
  assert.ok(malformedTick.every((candle)=>[candle.open,candle.high,candle.low,candle.close,candle.bodyWidth].every(Number.isFinite)));
  const doji={...drawing,dataSnapshot:{...drawing.dataSnapshot!,samples:samples.map((sample)=>({...sample,open:10,high:10,low:10,close:10}))}};
  const flat=ghostFeedCandleGeometry(doji,projector);
  assert.equal(flat.length,samples.length);
  assert.ok(flat.every((candle)=>candle.high!==candle.low),"Avg HL gives flat source bars a visible projected range");
  const horizontal={
    ...drawing,
    points:[{...drawing.points[0],price:12},{...drawing.points[1],price:12}],
    dataSnapshot:{...drawing.dataSnapshot!,tickSize:.01},
  };
  const horizontalGeometry=ghostFeedCandleGeometry(horizontal,{toX:projector.toX,toY:(price)=>price*10});
  const horizontalAverageRange=horizontalGeometry.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)/horizontalGeometry.length;
  assert.ok(Math.abs(horizontalAverageRange-2)<1e-9,"horizontal anchors use the projected tick height instead of a zero anchor slope");
  const legacyHorizontal={...horizontal,dataSnapshot:{...horizontal.dataSnapshot!,tickSize:undefined}};
  const legacyHorizontalGeometry=ghostFeedCandleGeometry(legacyHorizontal,{toX:projector.toX,toY:(price)=>price*10});
  const legacyHorizontalAverageRange=legacyHorizontalGeometry.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)/legacyHorizontalGeometry.length;
  const sourceAverageRange=samples.reduce((sum,sample)=>sum+sample.high-sample.low,0)/samples.length;
  assert.ok(Math.abs(legacyHorizontalAverageRange-sourceAverageRange*10)<1e-9,
    "legacy horizontal drawings estimate tick size from source OHLC range rather than one full price unit");
  const nonlinearProjector={
    toX:projector.toX,
    toY:(price:number)=>-100*Math.log(price),
  };
  const nonlinearGeometry=ghostFeedCandleGeometry(horizontal,nonlinearProjector);
  const nonlinearAverageRange=nonlinearGeometry.reduce((sum,candle)=>sum+Math.abs(candle.high-candle.low),0)/nonlinearGeometry.length;
  const expectedLocalTickRange=20*Math.abs(nonlinearProjector.toY(12.01)-nonlinearProjector.toY(12));
  assert.ok(Math.abs(nonlinearAverageRange-expectedLocalTickRange)<1e-9,
    "nonlinear price scales use the projected local tick height rather than the anchor span average");
});

test("Ghost Feed paints styled candles and shares candle geometry with hit testing and bounds",()=>{
  const fills:Array<{color:string;alpha:number;x:number;y:number;w:number;h:number}>=[];
  const strokes:Array<{color:string;path:number[]}>=[];
  const borders:Array<{color:string;x:number;y:number;w:number;h:number}>=[];
  let path:number[]=[];
  const context={
    save(){},restore(){},beginPath(){path=[];},
    moveTo(x:number,y:number){path.push(x,y);},lineTo(x:number,y:number){path.push(x,y);},
    stroke(this:{strokeStyle:string}){strokes.push({color:this.strokeStyle,path:[...path]});},
    fillRect(this:{fillStyle:string;globalAlpha:number},x:number,y:number,w:number,h:number){fills.push({color:this.fillStyle,alpha:this.globalAlpha,x,y,w,h});},
    strokeRect(this:{strokeStyle:string},x:number,y:number,w:number,h:number){borders.push({color:this.strokeStyle,x,y,w,h});},
    strokeStyle:"",fillStyle:"",lineWidth:1,globalAlpha:1,setLineDash(){},
  } as unknown as CanvasRenderingContext2D;
  const drawing={
    ...fixture("ghostFeed"),ghostFeedUpColor:"#010203",ghostFeedBorderUpColor:"#040506",
    ghostFeedWickColor:"#070809",ghostFeedTransparency:25,
  };
  const adapter=getTool("ghostFeed")!;
  const geometry=ghostFeedCandleGeometry(drawing,projector);
  adapter.render(context,drawing,projector,false);
  assert.equal(fills.length,samples.length);
  assert.equal(borders.length,samples.length);
  assert.equal(strokes.length,samples.length);
  assert.equal(fills[0].color,"#010203");
  assert.equal(fills[0].alpha,.75);
  assert.equal(borders[0].color,"#040506");
  assert.equal(strokes[0].color,"#070809");
  const first=geometry[0];
  assert.ok(adapter.hitTest(drawing,first.x,(first.open+first.close)/2,projector.toX,projector.toY)
    .some((hit)=>hit.target==="body"),"the rendered candle body is selectable");
  const box=adapter.boundingBox(drawing,projector.toX,projector.toY)!;
  assert.ok(box.x<=first.x-first.bodyWidth/2&&box.x+box.w>=first.x+first.bodyWidth/2);
  assert.ok(box.y<=Math.min(first.high,first.low)&&box.y+box.h>=Math.max(first.high,first.low));
  const noWickBox=adapter.boundingBox({...drawing,ghostFeedDrawWick:false},projector.toX,projector.toY)!;
  assert.ok(noWickBox.h<box.h,"hidden wick geometry is excluded from bounds");
  const doji={
    ...drawing,ghostFeedDrawWick:false,
    dataSnapshot:{...drawing.dataSnapshot!,samples:samples.map((sample)=>({...sample,open:10,high:10,low:10,close:10}))},
  };
  const dojiGeometry=ghostFeedCandleGeometry(doji,projector)[0];
  const dojiBox=adapter.boundingBox(doji,projector.toX,projector.toY)!;
  assert.ok(dojiBox.h>=1,"no-wick doji bounds include the one-pixel body painted by the renderer");
  assert.ok(adapter.hitTest(doji,dojiGeometry.x,dojiGeometry.open,projector.toX,projector.toY)
    .some((hit)=>hit.target==="body"),"the no-wick doji body remains selectable");
});
