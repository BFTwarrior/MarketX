import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const toolbar = source("src/components/toolbar/TopToolbar.tsx");
const chartControls = source("src/components/toolbar/TopToolbarChartControls.tsx");
const trailingControls = source("src/components/toolbar/TopToolbarTrailingControls.tsx");
const profileMenu = source("src/components/toolbar/TopToolbarProfileMenu.tsx");
const layoutMenu = source("src/components/toolbar/TopToolbarLayoutMenu.tsx");
const symbolSearch = source("src/components/toolbar/SymbolSearch.tsx");
const timeframeGroups = source("src/components/toolbar/TimeframeMenuGroups.tsx");
const customInterval = source("src/components/toolbar/CustomIntervalDialog.tsx");
const timeframeSelector = source("src/components/toolbar/TimeframeSelector.tsx");
const indicatorMenu = source("src/components/toolbar/IndicatorMenu.tsx");
const settingsMenu = source("src/components/toolbar/ChartSettingsMenu.tsx");
const referenceIcons = source("src/components/toolbar/ToolbarReferenceIcon.tsx");
const toolbarButton = source("src/components/toolbar/ToolbarButton.tsx");
const terminalLayout = source("src/components/layout/TerminalLayout.tsx");

function position(sourceText: string, marker: string): number {
  const index = sourceText.indexOf(marker);
  assert.notEqual(index, -1, `missing toolbar marker: ${marker}`);
  return index;
}

function openingTag(sourceText: string, tagName: string, attribute: string): string {
  const markerIndex = sourceText.indexOf(attribute);
  assert.notEqual(markerIndex, -1, `missing ${tagName} attribute: ${attribute}`);
  const tagStart = sourceText.lastIndexOf(`<${tagName}`, markerIndex);
  const tagEnd = sourceText.indexOf(">", markerIndex);
  assert.ok(tagStart >= 0 && tagEnd > markerIndex, `missing ${tagName} opening tag for ${attribute}`);
  return sourceText.slice(tagStart, tagEnd + 1);
}

test("toolbar controls follow the measured TradingView order and retain the compact trailing actions", () => {
  const orderedControls = [
    "<SymbolSearch />",
    'data-toolbar-control="compare"',
    "<TimeframeSelector",
    "<IndicatorMenu />",
    'data-toolbar-control="alerts"',
    'data-toolbar-control="replay"',
  ];
  const positions = orderedControls.map((marker) => position(chartControls, marker));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.doesNotMatch(toolbar, /<ConnectionBadge\b/);
  assert.doesNotMatch(trailingControls, /<LanguageMenu\b/);
  assert.match(toolbar, /<TopToolbarProfileMenu\b/);
  assert.doesNotMatch(trailingControls, /BottomDockMenu|name="panels"/);
  assert.match(profileMenu, /<RuntimeLogsMenuItem\b/);
  assert.match(
    toolbar,
    /<TopToolbarChartControls\s*\/>[\s\S]*?<TopToolbarTrailingControls\s/,
  );
  assert.match(
    trailingControls,
    /<TopToolbarLayoutMenu[\s\S]*?<ChartSettingsMenu\s*\/>[\s\S]*?data-toolbar-control="fullscreen"[\s\S]*?data-toolbar-control="snapshot"[\s\S]*?data-testid=\{`workspace-\$\{nextWorkspace\}`\}/,
  );
});

test("toolbar keeps both workspace actions wired to the existing workspace store", () => {
  assert.match(trailingControls, /nextWorkspace = desktopWorkspace === "chart" \? "trade" : "chart"/);
  assert.match(trailingControls, /if \(nextWorkspace === "trade"\) tradeEntryRef\.current\?\.showModal\(\);[\s\S]{0,60}else setDesktopWorkspace\("chart"\);/);
  assert.match(chartControls, /onClick=\{toggleReplay\}/);
  // The alerts entry exists on the top toolbar only (the right rail bell was
  // removed), so this button owns the docked panel toggle.
  assert.match(chartControls, /onClick=\{toggleAlertCenter\}/);
  assert.match(layoutMenu, /loadLayout\(layout\)/);
  assert.match(layoutMenu, /saveCurrentLayout\(\)/);
  // Presets are now typed in the menu definition, so the explicit assertion cast is unnecessary.
  assert.match(layoutMenu, /setChartLayoutPreset\(preset\)/);
});

test("timeframe selection keeps its change callback, custom interval and favorites behavior", () => {
  assert.match(timeframeSelector, /onClick=\{\(\) => onChange\(tf\)\}/);
  assert.match(timeframeSelector, /<TimeframeMenuGroups[\s\S]*?onChange=\{onChange\}/);
  assert.match(timeframeGroups, /onChange\(item\.timeframe\)/);
  assert.match(timeframeSelector, /onToggleFavorite=\{toggleFavorite\}/);
  assert.match(timeframeGroups, /onToggleFavorite\(item\.timeframe\)/);
  assert.match(timeframeSelector, /onAdd=\{\(nextTimeframe\) => \{/);
  assert.match(timeframeSelector, /addFavorite\(nextTimeframe\)/);
  assert.match(timeframeSelector, /onChange\(nextTimeframe\)/);
});

test("toolbar control geometry keeps measured sizes and a single outlined workspace pill", () => {
  assert.match(toolbar, /data-top-toolbar[\s\S]*?h-\[38px\]/);
  assert.ok(
    terminalLayout.includes('className={`${theme === "light" ? "h-[38px]" : "h-10"} shrink-0 border-b'),
    "the terminal header uses the 38px light and 40px dark X heights",
  );
  // BUG-002: the 38x38 hit area is owned by the shared shell, so asserting a
  // literal class string on each call site is stale. Live measurement at
  // 1920x1080 gives 38x38 for fullscreen/settings/layout/snapshot, 75x38 for
  // indicators/alerts/replay and 28px-high 14px-radius for the symbol capsule;
  // TradingView returns the same 38x38 and 0px-radius button box. Assert the
  // size variant each control selects, plus the shell definitions themselves.
  assert.match(toolbarButton, /icon:\s*"h-\[38px\] w-\[38px\]"/);
  assert.match(toolbarButton, /text:\s*"h-\[38px\] w-\[75px\]"/);
  const fullscreenControl = openingTag(trailingControls, "ToolbarButton", 'data-toolbar-control="fullscreen"');
  assert.match(fullscreenControl, /size="icon"/);
  const settingsControl = openingTag(settingsMenu, "ToolbarButton", 'data-toolbar-control="settings"');
  assert.match(settingsControl, /size="icon"/);
  const alertsControl = openingTag(chartControls, "ToolbarButton", 'data-toolbar-control="alerts"');
  assert.match(alertsControl, /size="text"/);
  const indicatorTrigger = openingTag(indicatorMenu, "ToolbarButton", 'data-toolbar-control="indicators"');
  assert.match(indicatorTrigger, /ref=\{triggerRef\}/);
  assert.match(indicatorTrigger, /size="text"/);
  const symbolTrigger = openingTag(symbolSearch, "button", 'data-toolbar-control="symbol"');
  assert.match(symbolTrigger, /className="flex h-\[28px\] min-w-\[128px\] items-center rounded-\[14px\] bg-toolbar-capsule pl-3 pr-\[34px\]/);
  const symbolLabelStart = symbolSearch.indexOf("<span", symbolSearch.indexOf('data-toolbar-control="symbol"'));
  const symbolLabelEnd = symbolSearch.indexOf(">", symbolLabelStart);
  assert.ok(symbolLabelStart >= 0 && symbolLabelEnd > symbolLabelStart, "missing symbol label span");
  assert.match(symbolSearch.slice(symbolLabelStart, symbolLabelEnd + 1), /text-sm font-semibold/);
  assert.match(timeframeSelector, /h-\[38px\]/);
  assert.match(timeframeSelector, /<CustomIntervalDialog/);
  assert.match(customInterval, /h-7[\s\S]*?rounded-md/);
  assert.match(trailingControls, /h-7 min-w-\[52px\][^"]*rounded-full border border-toolbar-divider bg-transparent/);
  assert.match(settingsMenu, /ToolbarReferenceIcon name="settings" size=\{28\}/);
  assert.match(layoutMenu, /<ToolbarReferenceIcon name="layout" size=\{28\}/);
  assert.match(trailingControls, /<ToolbarReferenceIcon name="fullscreen" size=\{28\}/);
  assert.match(trailingControls, /<ToolbarReferenceIcon name="snapshot" size=\{28\}/);
  assert.match(profileMenu, /width=\{260\}/);
  assert.ok(profileMenu.includes('bg-white shadow-[0_2px_8px_#00000014] dark:bg-[#1e1e1e]'));
  assert.match(profileMenu, /<Moon className=\{iconClass\} strokeWidth=\{1\.2\}/);
  assert.match(profileMenu, /<PanelLeft[\s\S]*?<Globe/);
});

test("toolbar uses an alert clock and thin outlines for adjacent controls", () => {
  assert.match(indicatorMenu, /ToolbarReferenceIcon name="indicators" size=\{28\}/);
  assert.match(referenceIcons, /M11\.118 6a\.5\.5 0 0 0-.447\.276L9\.809 8H5\.5A1\.5 1\.5 0 0 0 4 9\.5v10A1\.5 1\.5 0 0 0 5\.5 21h16a1\.5 1\.5 0 0 0 1\.5-1\.5v-10A1\.5 1\.5 0 0 0 21\.5 8h-4\.309l-.862-1\.724A\.5\.5 0 0 0 15\.882 6h-4\.764/);
  assert.match(referenceIcons, /M13\.5 18a3\.5 3\.5 0 1 0 0-7/);
  const alertIcon = referenceIcons.split('case "alerts":')[1]?.split("break;")[0] ?? "";
  assert.match(alertIcon, /A8\.5 8\.5 0 1 0/);
  assert.match(alertIcon, /M14\.5 9v5\.5H11/);
  assert.match(alertIcon, /fillRule="evenodd"/);
  assert.match(referenceIcons, /M7 18\.5A2\.5 2\.5 0 0 0 9\.5 21H12v1H9\.5/);
  assert.match(referenceIcons, /rect x="4\.5" y="5\.5" width="19" height="17"/);
});

test("symbol trigger omits exchange and contract badges while replay uses the reference glyph", () => {
  const triggerStart = symbolSearch.indexOf("trigger={(open) => (");
  const triggerEnd = symbolSearch.indexOf("        </button>", triggerStart);
  const trigger = symbolSearch.slice(triggerStart, triggerEnd);
  assert.doesNotMatch(trigger, /ExchangeLogo|contractTagOf|meta\?\.exchange/);
  // BUG-003: the capsule radius is 14px on a 28px-tall pill, matching the live
  // TradingView symbol button (28px high, 14px radius, `0px 34px 0px 12px`
  // padding). 14px is exactly half the height, so this *is* a fully rounded
  // pill geometrically; the old `doesNotMatch(/rounded-full/)` guard stays
  // because it forbids that literal Tailwind utility, not the pill shape.
  assert.match(trigger, /h-\[28px\][\s\S]*?rounded-\[14px\][\s\S]*?pl-3 pr-\[34px\]/);
  assert.doesNotMatch(trigger, /rounded-md|rounded-full/);
  assert.match(chartControls, /M13\.5 20V9l-6 5\.5 6 5\.5zM21\.5 20V9l-6 5\.5 6 5\.5z/);
});

test("legacy chart-task strip is not mounted above the chart", () => {
  const desktop = source("src/components/desktop/DesktopTerminal.tsx");
  assert.doesNotMatch(desktop, /ChartTaskTabs|chart-task-panel|chart-task-tab/);
  assert.match(desktop, /id="chart-panel"/);
});

test("compact toolbar controls share the 38px hit area and reference icon family", () => {
  const languageMenu = source("src/components/settings/LanguageMenu.tsx");
  const toolbarButton = source("src/components/toolbar/ToolbarButton.tsx");
  const logsEntry = source("src/components/layout/RuntimeLogsMenuItem.tsx");
  const referenceIcons = source("src/components/toolbar/ToolbarReferenceIcon.tsx");

  // The 38px hit area that every compact control shares comes from the shared
  // toolbar shell, not from each control's own class list. Asserting the shell
  // variant keeps that usability requirement covered without pinning a brittle
  // class string on a control that legitimately delegates its height.
  assert.match(
    toolbarButton,
    /plain:\s*"h-\[38px\]"/,
    'the shared toolbar shell must offer a variant that pins the 38px row height',
  );
  assert.match(
    languageMenu,
    /size="plain"/,
    "the compact language menu must use that shared variant",
  );
  assert.match(languageMenu, /min-w-\[52px\]/);
  // The trigger used to pick its icon size with a `compact ? 18 : 15` ternary.
  // It now renders two explicit branches, so each branch must keep its size:
  // 18px inside the toolbar strip, 15px for the roomy trigger outside it.
  assert.match(
    languageMenu,
    /<Languages size=\{18\} strokeWidth=\{1\.4\}/,
    "the compact toolbar trigger keeps the 18px reference icon",
  );
  assert.match(
    languageMenu,
    /<Languages size=\{15\} strokeWidth=\{1\.4\}/,
    "the roomy trigger outside the strip keeps the 15px icon",
  );
  assert.match(logsEntry, /setBottomTab\("logs"\)/);
  assert.match(logsEntry, /t\("panel\.openLogs"\)/);
  // Same delegation as the language menu: the square 38x38 hit area comes from
  // the `icon` variant of the shared shell, not from the dock's own classes.
  assert.match(
    toolbarButton,
    /icon:\s*"h-\[38px\] w-\[38px\]"/,
    "the shared toolbar shell must offer an icon variant with a 38x38 hit area",
  );
  assert.match(referenceIcons, /case "panels"/);
});

