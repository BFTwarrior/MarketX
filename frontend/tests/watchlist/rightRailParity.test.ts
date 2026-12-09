import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { drawingToolName } from "../../src/i18n/localization";
import { drawingObjectLabel } from "../../src/components/chart/drawing/objectTree/drawingObjectTree";
import { tokenizePineLine } from "../../src/components/pine/pineSyntaxModel";
import zh from "../../src/i18n/locales/zh";
import en from "../../src/i18n/locales/en";

const RAW_ROOT = path.resolve(__dirname, "../..");
const FRONTEND_ROOT = path.basename(RAW_ROOT).startsWith(".test-build")
  ? path.dirname(RAW_ROOT)
  : RAW_ROOT;

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(FRONTEND_ROOT, "src", relPath), "utf8");
}

test("tv-chevron-spring initializes rotate and transitions both transform and rotate", () => {
  const css = readSrc("app/globals.css");
  const ruleMatch = /\.tv-chevron-spring\s*\{[\s\S]*?\}/.exec(css);
  assert.ok(ruleMatch, ".tv-chevron-spring rule must exist in globals.css");
  const ruleBody = ruleMatch[0];
  assert.match(ruleBody, /rotate:\s*0deg\s*;/);
  assert.match(ruleBody, /transition:\s*[^;]*transform[^;]*,\s*[^;]*rotate/);
});

test("RightToolRail and i18n labels match TradingView rail tools and honest copy", () => {
  const rail = readSrc("components/layout/RightToolRail.tsx");
  assert.match(rail, /testId="right-tool-watchlist"/);
  assert.match(rail, /testId="right-tool-alerts"/);
  assert.match(rail, /testId="right-tool-objects"/);
  assert.match(rail, /rightRail\.watchlist/);
  assert.match(rail, /rightRail\.alerts/);
  assert.match(rail, /rightRail\.objectsAndData/);

  assert.equal(zh["rightRail.watchlist"], "自选表和详情");
  assert.equal(zh["rightRail.alerts"], "警报");
  assert.equal(zh["rightRail.objectsAndData"], "对象树和数据窗口");
  assert.doesNotMatch(zh["rightRail.watchlist"], /新闻/);
  assert.doesNotMatch(en["rightRail.watchlist"], /News/i);
});

test("RightRailIcon uses exact 44x44 TradingView viewBox SVGs", () => {
  const icons = readSrc("components/layout/RightRailIcon.tsx");
  assert.match(icons, /viewBox="0 0 44 44"/);
  assert.match(icons, /name === "watchlist"/);
  assert.match(icons, /name === "alerts"/);
  assert.match(icons, /name === "objects"/);
  assert.match(icons, /name === "pine"/);
  assert.match(icons, /M22\.38 10\.18/);
});

test("ObjectTreePanel renders TradingView segmented tabs and localizes drawing names and tooltips", () => {
  const panel = readSrc("components/chart/drawing/objectTree/ObjectTreePanel.tsx");
  assert.match(panel, /data-object-tree-tab="tree"/);
  assert.match(panel, /data-object-tree-tab="dataWindow"/);
  assert.match(panel, /<DataWindowPanel\s*\/>/);
  assert.match(panel, /useHoverTooltip/);
  assert.match(panel, /drawingToolName/);
  assert.doesNotMatch(panel, /label="Lock selected"/);
  assert.doesNotMatch(panel, /label="Hide selected"/);
  assert.doesNotMatch(panel, /label="Delete selected"/);
  assert.equal(zh["objectTree.tab.tree"], "对象树");
  assert.equal(zh["objectTree.tab.dataWindow"], "数据窗口");
  assert.equal(
    drawingObjectLabel({ tool: "trendline" }, (tool, fallback) =>
      drawingToolName("zh", tool, fallback),
    ),
    "趋势线",
  );
  assert.equal(
    drawingObjectLabel({ tool: "trendline" }, (tool, fallback) =>
      drawingToolName("en", tool, fallback),
    ),
    "Trendline",
  );
});

test("localeStore resolves system browser language dynamically", () => {
  const store = readSrc("store/localeStore.ts");
  assert.match(store, /detectBrowserLanguage\(candidate\)/);
});

test("PineEditor uses TradingView SVGs, syntax highlight, settings modal, and omits unsupported publishing", () => {
  const pine = readSrc("components/pine/PineEditor.tsx");
  const icons = readSrc("components/pine/PineIcons.tsx");
  const settings = readSrc("components/pine/PineEditorSettingsModal.tsx");

  assert.match(icons, /m24 11\.06-4\.57 4\.54/);
  assert.match(icons, /m10\.82 6\.82 8\.16 6\.8/);
  assert.match(icons, /M8\.4 10\.68A7 7 0 0 1 22 12\.65/);
  assert.match(icons, /M7\.5 13a1\.5 1\.5 0 1 0/);
  assert.match(icons, /M14 3H4a2 2 0 0 0-2 2/);

  assert.match(pine, /data-pine-add-to-chart/);
  assert.match(pine, /data-pine-save/);
  assert.match(pine, /data-pine-scripts-trigger/);
  assert.match(pine, /data-pine-more-trigger/);
  assert.match(pine, /data-pine-console-toggle/);
  assert.match(pine, /Pine Script®/);
  assert.match(settings, /data-pine-settings-dialog/);
  assert.doesNotMatch(pine, /publishPineScriptRemote/);
  assert.doesNotMatch(pine, /Publish script/);

  const tokens = tokenizePineLine('indicator("我的脚本") // comment');
  assert.ok(tokens.some((t) => t.text === "indicator" && t.kind === "keyword"));
  assert.ok(tokens.some((t) => t.text === '"我的脚本"' && t.kind === "string"));
  assert.ok(tokens.some((t) => t.kind === "comment"));
  assert.ok(tokenizePineLine("plot(close)").some((t) => t.text === "close" && t.kind === "builtin"));

  assert.equal(zh["pine.title"], "Pine 编辑器");
  assert.equal(zh["pine.addToChart"], "添加到图表");
  assert.equal(zh["pine.settings.title"], "编辑器设置");
});

test("RightRailIcon aligns api and settings strokes with 1px TV rail weight", () => {
  const icons = readSrc("components/layout/RightRailIcon.tsx");
  assert.doesNotMatch(icons, /strokeWidth=\{1\.5\}/);
  assert.match(icons, /strokeWidth=\{1\}/);
});

test("PineEditor matches TradingView gutter, font stack, and 465x509 settings modal", () => {
  const pine = readSrc("components/pine/PineEditor.tsx");
  const settings = readSrc("components/pine/PineEditorSettingsModal.tsx");
  const uiStore = readSrc("store/uiStore.ts");
  const terminalLayout = readSrc("components/layout/TerminalLayout.tsx");
  assert.match(pine, /w-\[64px\]/);
  assert.match(pine, /Menlo/);
  assert.match(settings, /w-\[465px\]/);
  assert.match(settings, /min-h-\[509px\]/);
  assert.match(settings, /h-\[34px\]/);
  assert.match(uiStore, /rightPanelRestoreWidthAtom/);
  assert.match(terminalLayout, /clampRightPanelWidth\(panels\.right,\s*rightPanelTab\)/);
});

test("menus and alert controls avoid blank backdrop blur and wrapping regressions", () => {
  const dropdown = readSrc("components/ui/Dropdown.tsx");
  const drawingToolbar = readSrc("components/toolbar/DrawingToolbar.tsx");
  const alertDialog = readSrc("components/alerts/CreateAlertDialog.tsx");
  const zh = readSrc("i18n/locales/zh.ts");
  assert.doesNotMatch(dropdown, /backdrop-blur-xl/);
  assert.doesNotMatch(drawingToolbar, /backdrop-blur-xl/);
  assert.match(drawingToolbar, /Escape/);
  assert.match(alertDialog, /whitespace-nowrap/);
  assert.match(zh, /"panel\.journal":\s*"交易日志"/);
  assert.match(zh, /"panel\.logs":\s*"运行日志"/);
});
