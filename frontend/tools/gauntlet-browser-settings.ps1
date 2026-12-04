$ErrorActionPreference = 'Stop'

$frontendRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location $frontendRoot
try {
  Write-Host '== Compile Node test suite =='
  npm run test:build
  if ($LASTEXITCODE -ne 0) { throw "test:build failed with exit code $LASTEXITCODE" }

  Write-Host '== Chart and UI unit tests =='
  $unitOutput = & node --test --test-reporter=tap .test-build/tests/chart/*.test.js .test-build/tests/ui/*.test.js 2>&1
  $unitExitCode = $LASTEXITCODE
  $unitOutput | Select-String '^# (tests|pass|fail|duration_ms)'
  if ($unitExitCode -ne 0) { throw "Chart/UI tests failed with exit code $unitExitCode" }

  Write-Host '== Playwright port guard tests =='
  $portOutput = & node --test --test-reporter=tap tests/ui/playwrightPortGuard.test.mjs 2>&1
  $portExitCode = $LASTEXITCODE
  $portOutput | Select-String '^# (tests|pass|fail|duration_ms)'
  if ($portExitCode -ne 0) { throw "Port guard tests failed with exit code $portExitCode" }

  Write-Host '== TypeScript =='
  npm run typecheck
  if ($LASTEXITCODE -ne 0) { throw "typecheck failed with exit code $LASTEXITCODE" }

  Write-Host '== ESLint =='
  npm run lint
  if ($LASTEXITCODE -ne 0) { throw "lint failed with exit code $LASTEXITCODE" }

  Write-Host '== Playwright configuration and test discovery only =='
  $browserList = & npm run test:chart-browser -- --list 2>&1
  $browserListExitCode = $LASTEXITCODE
  $browserList | Select-String '^Total:'
  if ($browserListExitCode -ne 0) { throw "Playwright test discovery failed with exit code $browserListExitCode" }

  Write-Host '== Production build =='
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Production build failed with exit code $LASTEXITCODE" }

  Write-Host 'Gauntlet passed. Browser UI/E2E tests were discovered but not launched.'
}
finally {
  Pop-Location
}
