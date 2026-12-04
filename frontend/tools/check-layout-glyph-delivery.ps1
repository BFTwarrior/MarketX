$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $reportDir = 'H:\shared\Codex\MT5-TradingView-WebTerminal\文档'
  & npm.cmd run test:build
  if ($LASTEXITCODE -ne 0) { throw 'test compilation failed' }
  $cases = @(Get-ChildItem -LiteralPath '.test-build/tests' -Recurse -Filter '*.test.js' -File | Sort-Object FullName | Select-Object -ExpandProperty FullName)
  if ($cases.Count -eq 0) { throw 'no compiled tests found' }
  & node --require ./.test-build/tests/shims/ky.js --test @cases *> (Join-Path $reportDir 'MarketLens-布局图标返修单测-20261022.log')
  $testExit = $LASTEXITCODE
  Get-Content -LiteralPath (Join-Path $reportDir 'MarketLens-布局图标返修单测-20261022.log') -Tail 14
  if ($testExit -ne 0) {
    Select-String -LiteralPath (Join-Path $reportDir 'MarketLens-布局图标返修单测-20261022.log') -Pattern '✖|not ok|Error:' | Select-Object -First 25
    throw 'full unit suite failed; inspect retained report'
  }
  & npm.cmd run typecheck
  if ($LASTEXITCODE -ne 0) { throw 'typecheck failed' }
  $lintFiles = @(
    'src/components/chart/settings/ChartSettingsDialog.tsx','src/components/chart/settings/SettingsReferenceIcon.tsx',
    'src/components/toolbar/TopToolbar.tsx','src/components/toolbar/ToolbarReferenceIcon.tsx','src/components/toolbar/TimeframeSelector.tsx',
    'src/components/toolbar/SymbolSearch.tsx','src/components/toolbar/IndicatorMenu.tsx','src/components/toolbar/ChartSettingsMenu.tsx',
    'src/components/toolbar/ConnectionBadge.tsx','src/components/toolbar/connectionBadgeModel.ts','src/components/toolbar/timeframeSelectorModel.ts',
    'src/components/layout/CustomDataSourcesPanel.tsx','src/components/layout/customDataSourcesPanelModel.ts',
    'src/components/layout/RightToolRail.tsx','src/components/layout/RightSidebar.tsx',
    'src/components/chart/ChartContextMenu.tsx','src/components/chart/ReferenceChartIcon.tsx',
    'src/components/replay/ReplayClientRuntime.tsx','src/components/replay/ReplaySelectionLayer.tsx','src/components/replay/ReplayFloatingToolbar.tsx',
    'src/services/replay/localBarReplay.ts','src/services/replay/replaySocket.ts',
    'src/services/market-data/customDataClient.ts','src/services/market-data/customDataSources.ts',
    'src/services/market-data/customDataProtocol.ts','src/services/market-data/customRequestPool.ts','src/services/market-data/customSourceHealth.ts',
    'src/services/market-data/providers/CustomDataProvider.ts','src/server/customDataProxy.ts','src/app/api/market-data/custom/route.ts',
    'src/store/chartSettingsModel.ts','src/store/chartSettingsStore.ts','src/components/chart/settings/chartSettingsCopy.ts','src/i18n/additionalLocales.ts'
  )
  $lintFiles += @('src/components/chart/ChartArea.tsx','src/components/chart/ChartPaneHud.tsx','src/components/chart/ChartLayoutWorkspace.tsx','src/components/chart/chartLayoutGeometry.ts','src/components/chart/chartSyncRuntime.ts','src/components/chart/useChartSynchronization.ts','src/services/market-data/timeframeAggregation.ts','src/services/market-data/HistoricalDataService.ts','src/services/market-data/MarketDataService.ts','src/store/replayLayoutStore.ts','src/store/layoutStore.ts')
  $lintFiles += @('src/hooks/useMarketData.ts','src/components/chart/ChartTimeToolbar.tsx','src/services/market-data/providers/BinanceProvider.ts')
  $lintFiles += @(Get-ChildItem src/components/toolbar -Filter '*Layout*' -File | Select-Object -ExpandProperty FullName)
  & npx.cmd eslint --max-warnings 0 @lintFiles
  if ($LASTEXITCODE -ne 0) { throw 'changed file lint failed' }
  & powershell.exe -NoProfile -File tools/check-live-candles-mutations.ps1
  if ($LASTEXITCODE -ne 0) { throw 'mutation regression failed' }
  & powershell.exe -NoProfile -File tools/check-multichart-mutations.ps1
  if ($LASTEXITCODE -ne 0) { throw 'multichart mutation regression failed' }
  & powershell.exe -NoProfile -File tools/check-layout-glyph-mutations.ps1
  if ($LASTEXITCODE -ne 0) { throw 'layout glyph mutation regression failed' }
} finally { Pop-Location }

