$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $mutants = @(
    @{Name='Aggregate volume';Path='.test-build/src/services/market-data/timeframeAggregation.js';Before='volume: bucket.reduce((sum, bar) => sum + bar.volume, 0)';After='volume: bucket.reduce((sum) => sum, 0)';Test='.test-build/tests/market-data/timeframeAggregation.test.js'},
    @{Name='Delayed synchronization echo';Path='.test-build/src/components/chart/chartSyncRuntime.js';Before='muted.has("dateRange")';After='false';Test='.test-build/tests/chart/chartSyncRuntime.test.js'},
    @{Name='Layout chart count';Path='.test-build/src/components/chart/chartLayoutGeometry.js';Before='const count = Math.max(...cells.flat()) + 1;';After='const count = Math.max(...cells.flat()) + 2;';Test='.test-build/tests/chart/chartLayoutGeometry.test.js'}
  )
  $executed=0
  foreach ($mutant in $mutants) {
    $full=(Resolve-Path -LiteralPath $mutant.Path).Path
    $original=[IO.File]::ReadAllText($full)
    $hash=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash
    if (($original.Split(@($mutant.Before),[StringSplitOptions]::None).Count - 1) -ne 1) { throw "Mutation requires one exact anchor: $($mutant.Name)" }
    try {
      [IO.File]::WriteAllText($full,$original.Replace($mutant.Before,$mutant.After))
      if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -eq $hash) { throw 'Mutation did not change compiled subject' }
      $result=& node --require ./.test-build/tests/shims/ky.js --test $mutant.Test 2>&1
      $executed++
      if ($LASTEXITCODE -eq 0 -or ($result -join "`n") -notmatch 'AssertionError') { throw "Mutation not killed by assertion: $($mutant.Name)" }
      Write-Output "KILLED: $($mutant.Name)"
    } finally {
      [IO.File]::WriteAllText($full,$original)
      if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -ne $hash) { throw 'Compiled subject restoration failed' }
    }
  }
  if ($executed -ne 3) { throw 'Mutation execution count mismatch' }
} finally { Pop-Location }
