$ErrorActionPreference = "Stop"
$sourcePath = Join-Path $PSScriptRoot "../src/i18n/localization.ts"
$original = [System.IO.File]::ReadAllText($sourcePath)
$needle = '"drawing.tools": "绘图工具"'
$mutant = '"drawing.tools": "Drawing tools"'
$occurrences = [regex]::Matches($original, [regex]::Escape($needle)).Count
if ($occurrences -ne 1) {
  throw "Expected one Chinese drawing.tools anchor; found $occurrences. No mutation was applied."
}

$changed = $false
try {
  [System.IO.File]::WriteAllText(
    $sourcePath,
    $original.Replace($needle, $mutant),
    [System.Text.UTF8Encoding]::new($false)
  )
  $changed = $true
  & npm.cmd run check:i18n
  $mutationExitCode = $LASTEXITCODE
  if ($mutationExitCode -eq 0) {
    throw "The i18n test suite did not detect the deliberate Chinese-label mutation."
  }
  Write-Host "Mutation detected: the Chinese drawing.tools label regression failed check:i18n as expected."
}
finally {
  if ($changed) {
    [System.IO.File]::WriteAllText(
      $sourcePath,
      $original,
      [System.Text.UTF8Encoding]::new($false)
    )
  }
}

& npm.cmd run check:i18n
if ($LASTEXITCODE -ne 0) {
  throw "check:i18n failed after restoring the original source."
}
