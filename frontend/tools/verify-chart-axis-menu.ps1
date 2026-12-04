$ErrorActionPreference = "Stop"

Write-Host "[1/4] TypeScript"
npm run typecheck

Write-Host "[2/4] ESLint (changed TypeScript files)"
npx eslint `
  src/components/chart/ChartAxisContextMenu.tsx `
  src/components/chart/ChartArea.tsx `
  src/components/chart/PriceChart.tsx `
  src/components/chart/settings/ChartSettingsDialog.tsx `
  src/store/chartSettingsModel.ts `
  tests/browser/chartAxisContextMenus.spec.ts

Write-Host "[3/4] Chart unit tests"
npm run test:chart

Write-Host "[4/4] Connected browser regression (requires the existing MarketLens server on port 3000)"
$env:PLAYWRIGHT_PORT = "3000"
try {
  npx playwright test -c playwright.connected.config.ts tests/browser/chartAxisContextMenus.spec.ts
} finally {
  Remove-Item Env:PLAYWRIGHT_PORT -ErrorAction SilentlyContinue
}

Write-Host "Verification completed."
