$ErrorActionPreference = "Stop"

$frontendRoot = Split-Path -Parent $PSScriptRoot
Push-Location $frontendRoot
try {
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw "TypeScript typecheck failed ($LASTEXITCODE)." }

    npm run test:drawing
    if ($LASTEXITCODE -ne 0) { throw "Drawing unit suite failed ($LASTEXITCODE)." }

    npx eslint `
        src/components/chart/DrawingLayer.tsx `
        src/components/chart/drawing/CursorModeOverlay.tsx `
        src/components/chart/drawing/interaction/DrawingInteractionManager.ts `
        src/components/chart/drawing/tools/adapters.ts `
        src/components/chart/drawing/tools/plugins/AnnotationTools.ts `
        src/components/chart/drawing/tools/plugins/GannGridTools.ts `
        src/components/chart/drawing/tools/plugins/LabeledPatternTools.ts `
        src/components/chart/drawing/tools/plugins/SineLineTool.ts `
        src/types/drawingToolManifest.ts `
        src/i18n/localization.ts
    if ($LASTEXITCODE -ne 0) { throw "Targeted ESLint failed ($LASTEXITCODE)." }

    npx playwright test tests/browser/missingDrawingTools.spec.ts
    if ($LASTEXITCODE -ne 0) { throw "New drawing tools browser tests failed ($LASTEXITCODE)." }

    npx playwright test tests/browser/drawingInteractions.spec.ts `
        --grep "all persistent tools register|Phase 8 Wave B level, radial, grid, and pitchfork gestures|selected and all drawing bulk actions"
    if ($LASTEXITCODE -ne 0) { throw "Drawing browser regression tests failed ($LASTEXITCODE)." }
}
finally {
    Pop-Location
}
