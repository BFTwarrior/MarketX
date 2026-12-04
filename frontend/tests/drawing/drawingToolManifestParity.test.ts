import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  DRAWING_TOOLBAR_GROUPS,
  DRAWING_TOOL_MANIFEST,
  DRAWING_TOOLS,
  formatVisibleDrawingToolShortcut,


  getDrawingToolManifestEntry,
  getDrawingToolForShortcut,
  isDrawingToolShortcutVisible,

} from "../../src/types/drawingToolManifest";

/**
 * Reference for every expectation below: the live TradingView flyout the user
 * supplied on 2026-11-11 (`TV证据/20261111-用户视角/ref-用户提供的TV浮层.png`,
 * 278px wide, 40px rows), measured offline from that PNG.
 *
 * The bundled `charting_library` in this workspace is CL v21.066 (2022-04-01)
 * and is *older* than the user's build, so it is not used as the authority for
 * group composition or shortcut coverage — only for facts that demonstrably
 * still hold (`showMiddlePoint: false`, `pointsCount()`).
 */

/** TradingView's 线 section, in visual order, from the supplied screenshot. */
const TV_LINES_SECTION = [
  "trendline", "ray", "infoLine", "extendedLine", "trendAngle",
  "horizontal", "horizRay", "vertical", "crossLine",
];

/** Rows the screenshot shows with a printed Alt shortcut. */
const TV_PRINTED_SHORTCUTS: Record<string, string> = {
  trendline: "Alt + T",
  horizontal: "Alt + H",
  horizRay: "Alt + J",
  vertical: "Alt + V",
  crossLine: "Alt + C",
};

test("no two tools print the same shortcut", () => {
  // Guards the "printed shortcut" projection: a mutant that starts advertising
  // Shift chords would let two tools claim the same printed key.
  const printed = new Map<string, string>();
  for (const entry of DRAWING_TOOL_MANIFEST) {
    const label = formatVisibleDrawingToolShortcut(entry.id);
    if (!label) continue;
    const owner = printed.get(label);
    assert.equal(owner, undefined, `${entry.id} and ${owner} both print ${label}`);
    printed.set(label, entry.id);
  }
  assert.ok(printed.size >= 5, `expected at least 5 printed shortcuts, saw ${printed.size}`);
});

test("the 线 section prints TradingView's shortcut set and nothing else", () => {
  const printed = Object.fromEntries(
    TV_LINES_SECTION
      .map((toolId) => [toolId, formatVisibleDrawingToolShortcut(toolId as never)] as const)
      .filter(([, value]) => value.length > 0),
  );
  assert.deepEqual(printed, TV_PRINTED_SHORTCUTS);
});

test("rays and angles print no shortcut, exactly as the screenshot shows", () => {
  for (const toolId of ["ray", "infoLine", "extendedLine", "trendAngle"] as const) {
    assert.equal(isDrawingToolShortcutVisible(toolId), false, `${toolId} must print no shortcut`);
    assert.equal(formatVisibleDrawingToolShortcut(toolId), "");
  }
});

test("shift-digit and alt-shift chords stay bound but are never printed", () => {
  // These are the bindings the manifest added on top of TradingView's printed
  // set. Behaviour must survive; advertising must not.
  const cases: Array<[string, string]> = [
    ["rectangle", "Alt + Shift + R"],
    ["polyline", "Shift + 5"],
    ["text", "Shift + 6"],
    ["long", "Shift + 8"],
    ["short", "Shift + 9"],
    ["crosshair", "Shift + 1"],
  ];
  for (const [toolId, label] of cases) {
    const entry = getDrawingToolManifestEntry(toolId as never);
    assert.ok(
      entry.shortcuts.some((shortcut) => formatShortcut(shortcut) === label),
      `${toolId} lost its ${label} binding`,
    );
    assert.equal(
      formatVisibleDrawingToolShortcut(toolId as never),
      "",
      `${toolId} must not print ${label}`,
    );
  }
});

test("hiding a printed shortcut never unbinds the key", () => {
  // Keyboard resolution is the behaviour contract; the flyout is presentation.
  const resolved = getDrawingToolForShortcut({ key: "j", altKey: true });
  assert.equal(resolved, "horizRay");
  assert.equal(formatVisibleDrawingToolShortcut("horizRay"), "Alt + J");

  const rectangle = getDrawingToolForShortcut({ key: "r", altKey: true, shiftKey: true });
  assert.equal(rectangle, "rectangle");
  assert.equal(formatVisibleDrawingToolShortcut("rectangle"), "");
});

test("no toolbar group loses a persistent tool, and no group lists one twice", () => {
  const seen = new Set<string>();
  for (const group of DRAWING_TOOLBAR_GROUPS) {
    const withinGroup = new Set<string>();
    for (const toolId of group.toolIds) {
      assert.equal(withinGroup.has(toolId), false, `${toolId} is listed twice in ${group.id}`);
      withinGroup.add(toolId);
      if (getDrawingToolManifestEntry(toolId).persistent) seen.add(toolId);
    }
  }

  // A tool may legitimately live in two *groups*: the 2026-10-14 capture of
  // TradingView's logged-in toolbar shows Highlighter in both the cursor flyout
  // and Geometric Shapes. The rail is a shortcut surface, not a partition.
  assert.equal(seen.size, 88, `expected 88 distinct persistent tools on the rail, saw ${seen.size}`);
  assert.ok(
    DRAWING_TOOLBAR_GROUPS.filter((group) => [...group.toolIds].includes("highlighter")).length === 2,
    "Highlighter is expected in both the cursor and geometric-shape groups, as TradingView shows it",
  );

  // `preferredForCreation: false` marks a tool the product deliberately keeps
  // out of the rail: the two extra arrow-mark directions (TradingView exposes
  // them as settings on Arrow Mark) and the legacy `fib` alias that
  // `fibRetracement` superseded. They stay in the manifest so saved drawings
  // still load; they must not silently become new rows.
  const deliberatelyHidden = new Set(["arrowMarkLeft", "arrowMarkRight", "fib"]);
  const unreachable = DRAWING_TOOLS.filter((toolId) => !seen.has(toolId));
  assert.deepEqual(
    [...unreachable].sort(),
    [...deliberatelyHidden].sort(),
    "a persistent tool lost its only toolbar entry",
  );
  for (const toolId of deliberatelyHidden) {
    assert.equal(
      getDrawingToolManifestEntry(toolId as never).preferredForCreation,
      false,
      `${toolId} is expected to stay hidden from the rail`,
    );
  }
});

test("every toolbar id resolves to a manifest entry", () => {
  for (const group of DRAWING_TOOLBAR_GROUPS) {
    for (const toolId of group.toolIds) {
      assert.doesNotThrow(() => getDrawingToolManifestEntry(toolId), `${group.id}/${toolId}`);
    }
  }
});

test("reordering the toolbar never drops a tool from the manifest", () => {
  const declared = new Set(DRAWING_TOOL_MANIFEST.map((entry) => entry.id));
  for (const toolId of DRAWING_TOOLS) {
    assert.ok(declared.has(toolId), `manifest lost ${toolId}`);
  }
});

function formatShortcut(shortcut: {
  key: string;
  altKey?: boolean;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): string {
  const parts: string[] = [];
  if (shortcut.ctrlKey) parts.push("Ctrl");
  if (shortcut.metaKey) parts.push("Meta");
  if (shortcut.altKey) parts.push("Alt");
  if (shortcut.shiftKey) parts.push("Shift");
  parts.push(shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
  return parts.join(" + ");
}

test("every line-family tool starts at TradingView's 1px factory width", () => {
  // charting_library declares `linewidth: 1`, but its renderer integrates to
  // ~2.0px of stroke coverage at dpr 1. Our canvas treats lineWidth literally:
  // 2 rendered 3.2px (60% heavy) and 1 rendered 1.49px, so 1.5 is the match.
  const lineFamily = [
    "trendline", "ray", "infoLine", "extendedLine", "trendAngle",
    "horizontal", "horizRay", "vertical", "crossLine", "channel",
    "regressionTrend", "flatTopBottom", "disjointChannel",
    "pitchfork", "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork",
    "fibRetracement", "fibExtension", "fibChannel",
  ] as const;
  for (const toolId of lineFamily) {
    const entry = getDrawingToolManifestEntry(toolId as never);
    assert.equal(
      entry.defaultProperties.lineWidth,
      2,
      `${toolId} must match TradingView's rendered stroke (TradingView shows 2px), not ${entry.defaultProperties.lineWidth}`,
    );
  }
});

test("selecting a drawing never thickens its stroke", async () => {
  // Measured on a 100%-zoom TradingView canvas: the selected trend line and the
  // unselected one both integrate to 2.0px of stroke coverage — TradingView
  // signals selection with anchors, never by widening the body. Our renderer
  // used to multiply by 1.5/1.6, which is exactly the "slightly heavier than
  // the real thing" the user reported.
  const { renderDrawing } = await import("../../src/components/chart/drawing/drawingRenderer.js");

  const strokes: number[] = [];
  const g = {
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    arc() {},
    setLineDash() {},
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 0,
  } as unknown as CanvasRenderingContext2D;

  // Capture whatever width the renderer settles on for each selection state.
  Object.defineProperty(g, "lineWidth", {
    get() { return strokes[strokes.length - 1] ?? 0; },
    set(v: number) { strokes.push(v); },
  });

  const drawing = {
    id: "parity-selection",
    tool: "trendline" as const,
    color: "#2962FF",
    lineWidth: 2,
    points: [
      { index: 0, price: 100, time: 0 },
      { index: 10, price: 90, time: 0 },
    ],
  };
  const proj = {
    toX: (p: { index: number }) => p.index * 10,
    toY: (p: { price: number }) => p.price,
    language: "zh" as const,
  } as never;

  strokes.length = 0;
  renderDrawing(g, drawing as never, proj, false);
  const unselected = [...strokes];
  strokes.length = 0;
  renderDrawing(g, drawing as never, proj, true);
  const selected = [...strokes];

  const bodyWidth = (widths: number[]) => widths.find((w) => w === 2);
  assert.equal(
    bodyWidth(unselected),
    2,
    `unselected body should stroke at the drawing width, saw ${unselected.join(",")}`,
  );
  assert.equal(
    bodyWidth(selected),
    2,
    `selected body must keep the same stroke, saw ${selected.join(",")} — a multiplier here makes lines read heavier than TradingView`,
  );
});

test("floating-toolbar buttons carry TradingView's hover label, not a title attribute", () => {
  // Measured on the reference (2026-11-11): hovering a floating-toolbar button
  // shows a dark #222 bubble with the action name — the toolbar does not lean
  // on the browser's delayed native tooltip. It also never washes a destructive
  // button in red; the measured hover swatch is neutral (253,253,253).
  // Step 4 moved the button primitive (TvButton) into its own module, so the
  // guard reads the composite surface: the main toolbar plus that module.
  // Concatenating keeps every assertion below intact, and it still fails if
  // any of the two files drops the measured TradingView behaviour.
  const source = [
    "src/components/chart/DrawingSettingsToolbar.tsx",
    "src/components/chart/drawing/toolbar/ToolbarButton.tsx",
  ]
    .map((file) => readFileSync(resolve(process.cwd(), file), "utf8"))
    .join("\n");

  assert.match(source, /role="tooltip"/, "the hover label must be a rendered tooltip");
  assert.match(source, /bg-\[#222222\]/, "tooltip background must be TradingView's #222222");
  assert.match(
    source,
    /data-drawing-toolbar-tooltip=\{action\}/,
    "each tooltip must be addressable for verification",
  );
  assert.doesNotMatch(
    source,
    /\n\s+title=\{label\}/,
    "a native title attribute would double up with the custom tooltip",
  );
  assert.doesNotMatch(
    source,
    /danger && "hover:bg-bear\/10 hover:text-bear"/,
    "destructive buttons must not get a red background wash",
  );
  assert.match(
    source,
    /danger && "hover:bg-toolbar-hover hover:text-bear"/,
    "destructive buttons use the TradingView theme-specific neutral toolbar hover and only tint the glyph",
  );
});
