$ErrorActionPreference = 'Stop'
$frontendRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location $frontendRoot
try {
  Write-Host '== Compile unit suite =='
  & npm run test:build
  if ($LASTEXITCODE -ne 0) { throw "test:build failed with exit code $LASTEXITCODE" }

  Write-Host '== Chart and UI unit tests =='
  & node --test .test-build/tests/chart/*.test.js .test-build/tests/ui/*.test.js
  if ($LASTEXITCODE -ne 0) { throw "Chart/UI tests failed with exit code $LASTEXITCODE" }

  Write-Host '== Mutation sensitivity =='
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'mutants-chart-grid.ps1')
  if ($LASTEXITCODE -ne 0) { throw "Mutation checks failed with exit code $LASTEXITCODE" }

  Write-Host '== Focused browser verification (trace disabled; no screenshots saved) =='
  $env:PLAYWRIGHT_PORT = '3115'
  & npm run test:chart-browser -- tests/browser/chartSettingsDialog.spec.ts tests/browser/chartGridZoom.spec.ts --trace off
  if ($LASTEXITCODE -ne 0) { throw "Focused browser tests failed with exit code $LASTEXITCODE" }

  Write-Host '== TypeScript =='
  & npm run typecheck
  if ($LASTEXITCODE -ne 0) { throw "typecheck failed with exit code $LASTEXITCODE" }

  Write-Host '== ESLint =='
  & npm run lint
  if ($LASTEXITCODE -ne 0) { throw "lint failed with exit code $LASTEXITCODE" }

  Write-Host '== Production build =='
  & npm run build
  if ($LASTEXITCODE -ne 0) { throw "build failed with exit code $LASTEXITCODE" }

  Write-Host 'Chart-grid gauntlet passed.'
}
finally {
  Remove-Item Env:PLAYWRIGHT_PORT -ErrorAction SilentlyContinue
  Pop-Location
}
