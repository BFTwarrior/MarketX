$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $target = '.test-build/src/components/chart/drawing/deepentropyLivePreview.js'
  $test = '.test-build/tests/drawing/deepentropyLivePreview.test.js'
  $mutants = @(
    @{Name='Disconnect delegated updates';Before='manager.on("update", session.onUpdate)';After='manager.on("update", () => {})';TestName='delegated update events publish current group geometry before gestureEnd'},
    @{Name='Overwrite pending geometry';Before='points: copyPoints(current.points)';After='points: next.points';TestName='store reconciliation preserves active pointer geometry'},
    @{Name='Allow rejected gesture reentry';Before='options.isSyncing() || rejectedIds.has(updatedPackageDrawing.id)';After='options.isSyncing()';TestName='a rejected drawing stays out for the rest of the gesture'}
  )
  & node --test $test
  if ($LASTEXITCODE -ne 0) { throw 'Delegated preview baseline is not green' }
  $executed = 0
  foreach ($mutant in $mutants) {
    $full = (Resolve-Path -LiteralPath $target).Path
    $original = [IO.File]::ReadAllText($full)
    $hash = (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash
    if (($original.Split(@($mutant.Before), [StringSplitOptions]::None).Count - 1) -ne 1) { throw "Mutation anchor not unique: $($mutant.Name)" }
    try {
      [IO.File]::WriteAllText($full, $original.Replace($mutant.Before, $mutant.After))
      if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -eq $hash) { throw 'Mutation unchanged' }
      $result = & node --test $test 2>&1
      $exit = $LASTEXITCODE
      $executed++
      $failure = $result -join "`n"
      if ($exit -eq 0 -or $failure -notmatch 'AssertionError' -or $failure -notmatch ('(?m)^(?:not ok\s+\d+\s+-\s+|.*[✖])' + '.*' + [regex]::Escape($mutant.TestName))) {
        throw "Mutant survived or did not fail its named assertion: $($mutant.Name)`n$failure"
      }
      Write-Output "KILLED: $($mutant.Name)"
    } finally {
      [IO.File]::WriteAllText($full, $original)
      if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash -ne $hash) { throw 'Mutant restoration failed' }
    }
  }
  if ($executed -ne 3) { throw 'Incomplete delegated mutation run' }
} finally { Pop-Location }
