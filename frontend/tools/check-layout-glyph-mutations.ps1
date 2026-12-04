$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $target='.test-build/src/components/toolbar/layoutGlyphGeometry.js'
  $test='.test-build/tests/chart/layoutGlyphGeometry.test.js'
  $mutants=@(
    @{Name='Missing glyph divider';Before='two_horizontal: [[9, 1, 1, 15]],';After='two_horizontal: [],'},
    @{Name='Double-width glyph divider';Before='two_horizontal: [[9, 1, 1, 15]],';After='two_horizontal: [[9, 1, 2, 15]],'},
    @{Name='Swapped four-pane menu order';Before='"grid_2x2", "four_rows", "four_columns"';After='"grid_2x2", "four_columns", "four_rows"'}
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
