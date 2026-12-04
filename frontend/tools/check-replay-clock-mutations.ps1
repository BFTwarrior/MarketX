$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $target='.test-build/src/services/replay/localBarReplay.js'
  $test='.test-build/tests/replay/localBarReplay.test.js'
  $mutants=@(
    @{Name='Ignore selected clock slot';Before='const requestedClockSlot = input.clockSlot ?? input.tracks[0].slot;';After='const requestedClockSlot = input.tracks[0].slot;'},
    @{Name='Expose higher timeframe at open';Before='return Date.parse(bar.time) / 1000 + intervalSeconds;';After='return Date.parse(bar.time) / 1000;'},
    @{Name='Lose per-track interval metadata';Before='baseIntervalSeconds: track.intervalSeconds,';After='baseIntervalSeconds: this.clockTrack.intervalSeconds,'}
  )
  $executed=0
  foreach($mutant in $mutants) {
    $full=(Resolve-Path -LiteralPath $target).Path
    $original=[IO.File]::ReadAllText($full)
    $hash=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash
    if(($original.Split(@($mutant.Before),[StringSplitOptions]::None).Count-1) -ne 1) { throw "Expected unique mutation anchor: $($mutant.Name)" }
    try {
      [IO.File]::WriteAllText($full,$original.Replace($mutant.Before,$mutant.After))
      if((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -eq $hash) { throw 'Mutation unchanged' }
      $result=& node --test $test 2>&1
      $executed++
      if($LASTEXITCODE -eq 0 -or ($result -join "`n") -notmatch 'AssertionError') { throw "Mutant survived or failed without assertion: $($mutant.Name)" }
      Write-Output "KILLED: $($mutant.Name)"
    } finally {
      [IO.File]::WriteAllText($full,$original)
      if((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -ne $hash) { throw 'Mutant restoration failed' }
    }
  }
  if($executed -ne 3) { throw 'Incomplete mutation run' }
} finally { Pop-Location }
