$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..")
try {
  $mutants = @(
    @{Name="Replay cadence";Path=".test-build/src/services/replay/localBarReplay.js";Before="1000 / speed";After="60000 / speed";Test=".test-build/tests/replay/localBarReplay.test.js"},
    @{Name="OHLC validation";Path=".test-build/src/services/market-data/customDataProtocol.js";Before="if (high < Math.max(open, low, close) || low > Math.min(open, high, close))";After="if (false)";Test=".test-build/tests/market-data/customDataProtocol.test.js"},
    @{Name="Private network rejection";Path=".test-build/src/server/customDataProxy.js";Before="addresses.some((entry) => !isPublicAddress(entry.address, entry.family))";After="addresses.some(() => false)";Test=".test-build/tests/market-data/customDataProxy.test.js"},
    @{Name="Deleted source revision";Path=".test-build/src/services/market-data/customDataSources.js";Before="if (expectedRevision !== undefined && expectedRevision !== (0, exports.getCustomSourceRevision)(valid.id))";After="if (false)";Test=".test-build/tests/market-data/customDataSources.test.js"},
    @{Name="Custom HTTP concurrency";Path=".test-build/src/services/market-data/customRequestPool.js";Before="this.active < this.capacity";After="this.active < 1000";Test=".test-build/tests/market-data/customRequestPool.test.js"}
  )
  foreach ($mutant in $mutants) {
    $full=(Resolve-Path -LiteralPath $mutant.Path).Path
    $original=[IO.File]::ReadAllText($full)
    $hash=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash
    if (!$original.Contains($mutant.Before)) { throw "Missing mutation anchor: $($mutant.Name)" }
    try {
      [IO.File]::WriteAllText($full,$original.Replace($mutant.Before,$mutant.After))
      $result=& node --require ./.test-build/tests/shims/ky.js --test $mutant.Test 2>&1
      $exitCode=$LASTEXITCODE
      if($exitCode -eq 0 -or ($result -join "`n") -notmatch 'AssertionError') {throw "Mutation not killed by assertion: $($mutant.Name)"}
      Write-Output "KILLED: $($mutant.Name)"
    } finally {
      [IO.File]::WriteAllText($full,$original)
      if((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -ne $hash) {throw "Failed to restore $full"}
    }
  }
} finally {Pop-Location}
