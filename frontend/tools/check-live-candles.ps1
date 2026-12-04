$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..")
try {
  & npm.cmd run test:build
  if ($LASTEXITCODE -ne 0) { throw "test build failed" }
  $cases = @(
    ".test-build/tests/ui/contentSecurityPolicy.test.js",
    ".test-build/tests/chart/marketSymbols.test.js",
    ".test-build/tests/chart/chartContextMenuModel.test.js"
  )
  $cases += (Get-ChildItem .test-build/tests/market-data -Filter '*.test.js').FullName
  $cases += (Get-ChildItem .test-build/tests/replay -Filter '*.test.js').FullName
  $cases += (Get-ChildItem .test-build/tests/chart -Filter '*candle*.test.js').FullName
  & node --require ./.test-build/tests/shims/ky.js --test @cases
  if ($LASTEXITCODE -ne 0) { throw "regression tests failed" }
  & npm.cmd run typecheck
  if ($LASTEXITCODE -ne 0) { throw "types failed" }
  & npx.cmd eslint src/services/market-data/providers/BinanceProvider.ts src/services/security/contentSecurityPolicy.ts src/components/chart/replaySelectionFrame.ts src/components/chart/CurrentPriceMarker.tsx src/components/replay/ReplaySelectionLayer.tsx src/components/replay/ReplayClientRuntime.tsx src/components/replay/ReplayFloatingToolbar.tsx src/services/replay/localBarReplay.ts src/services/replay/replaySocket.ts src/components/chart/ChartContextMenu.tsx src/components/chart/ReferenceChartIcon.tsx src/components/layout/RightToolRail.tsx src/components/layout/RightSidebar.tsx src/components/layout/CustomDataSourcesPanel.tsx src/services/market-data/customDataSources.ts src/services/market-data/customDataClient.ts src/services/market-data/customDataProtocol.ts src/services/market-data/providers/CustomDataProvider.ts src/server/customDataProxy.ts src/app/api/market-data/custom/route.ts src/services/market-data/MarketDataService.ts src/services/market-data/HistoricalDataService.ts src/store/marketSymbolStore.ts src/services/market-data/symbols.ts src/store/uiStore.ts
  if ($LASTEXITCODE -ne 0) { throw "changed-file lint failed" }
} finally { Pop-Location }
