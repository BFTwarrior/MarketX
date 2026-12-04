$ErrorActionPreference = 'Stop'
$frontendRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location $frontendRoot
try {
  function Assert-MutationRejected([string]$relativePath, [string]$needle, [string]$replacement, [string[]]$tests) {
    $path = (Resolve-Path -LiteralPath $relativePath).Path
    if (-not $path.StartsWith($frontendRoot, [StringComparison]::OrdinalIgnoreCase)) {
      throw "Mutation path escaped isolated frontend: $path"
    }
    $original = [IO.File]::ReadAllText($path)
    if (-not $original.Contains($needle)) { throw "Mutation anchor not found: $relativePath / $needle" }
    $mutated = $original.Replace($needle, $replacement)
    try {
      [IO.File]::WriteAllText($path, $mutated, [Text.UTF8Encoding]::new($false))
      & npm run test:build
      if ($LASTEXITCODE -ne 0) { throw "Mutant failed to compile before its focused assertion: $relativePath" }
      & node --test $tests
      $testExit = $LASTEXITCODE
      if ($testExit -eq 0) { throw "Mutation survived the focused assertions: $relativePath / $needle" }
      Write-Host "Mutation rejected as expected: $relativePath"
    }
    finally {
      [IO.File]::WriteAllText($path, $original, [Text.UTF8Encoding]::new($false))
    }
  }

  Assert-MutationRejected 'src/store/chartSettingsModel.ts' 'vertGridStyle: "dotted"' 'vertGridStyle: "solid"' @('.test-build/tests/chart/chartSettingsOptions.test.js')
  Assert-MutationRejected 'src/components/chart/chartVisualProfile.ts' 'PRICE_SCALE_TICK_MARK_DENSITY = 2.5' 'PRICE_SCALE_TICK_MARK_DENSITY = 3.5' @('.test-build/tests/chart/chartVisualProfile.test.js')
  Assert-MutationRejected 'src/components/chart/settings/chartSettingsOptions.ts' 'dashed: 2' 'dashed: 1' @('.test-build/tests/chart/chartSettingsOptions.test.js')
}
finally {
  Pop-Location
}
