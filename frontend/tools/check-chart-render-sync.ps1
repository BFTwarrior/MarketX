$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    npm run test:build
    if ($LASTEXITCODE -ne 0) { throw 'test build failed' }
    node --test .test-build/tests/chart/*.test.js .test-build/tests/drawing/*.test.js
    if ($LASTEXITCODE -ne 0) { throw 'chart/drawing tests failed' }
    node tools/check-chart-render-sync.mjs
    if ($LASTEXITCODE -ne 0) { throw 'mutation/coverage failed' }
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw 'typecheck failed' }
    npx eslint src/components/chart/chartRenderSync.ts src/components/chart/chartPaintDiagnostics.ts src/components/chart/PriceChart.tsx src/components/chart/DrawingLayer.tsx src/components/chart/drawing/renderer/CanvasRenderer.ts tests/chart/chartRenderSync.test.ts tests/chart/chartPaintDiagnostics.test.ts tests/drawing/canvasRendererCache.test.ts tools/check-chart-render-sync.mjs
    if ($LASTEXITCODE -ne 0) { throw 'lint failed' }
} finally { Pop-Location }
