$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    npm run test:build
    if ($LASTEXITCODE -ne 0) { throw 'test build failed' }
    node --test .test-build/tests/chart/*.test.js .test-build/tests/drawing/*.test.js
    if ($LASTEXITCODE -ne 0) { throw 'chart and drawing tests failed' }
    node tools/check-native-price-marker.mjs
    if ($LASTEXITCODE -ne 0) { throw 'native price marker coverage or mutation failed' }
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw 'typecheck failed' }
    npx eslint src/components/chart/nativePriceMarker.ts src/components/chart/PriceChart.tsx src/components/chart/chartRenderSync.ts tests/chart/nativePriceMarker.test.ts tools/check-native-price-marker.mjs
    if ($LASTEXITCODE -ne 0) { throw 'lint failed' }
} finally { Pop-Location }
