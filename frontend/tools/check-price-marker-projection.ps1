$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    npm run test:chart
    if ($LASTEXITCODE -ne 0) { throw 'chart tests failed' }
    node tools/check-price-marker-projection.mjs
    if ($LASTEXITCODE -ne 0) { throw 'projection mutation/coverage failed' }
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw 'typecheck failed' }
    npx eslint src/components/chart/PriceChart.tsx src/components/chart/priceMarkerProjection.ts tests/chart/priceMarkerProjection.test.ts tools/check-price-marker-projection.mjs
    if ($LASTEXITCODE -ne 0) { throw 'lint failed' }
} finally {
    Pop-Location
}
