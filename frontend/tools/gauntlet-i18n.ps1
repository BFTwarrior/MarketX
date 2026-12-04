$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..")
try {
  $checks = @(
    "check:i18n",
    "typecheck",
    "lint",
    "build"
  )
  foreach ($check in $checks) {
    Write-Host "`n=== npm run $check ==="
    & npm.cmd run $check
    if ($LASTEXITCODE -ne 0) {
      throw "npm run $check failed with exit code $LASTEXITCODE."
    }
  }

  Write-Host "`n=== i18n mutation check ==="
  & (Join-Path $PSScriptRoot "mutants-i18n.ps1")
  if ($LASTEXITCODE -ne 0) {
    throw "The i18n mutation check failed with exit code $LASTEXITCODE."
  }
  Write-Host "`nAll localization gauntlet checks passed."
}
finally {
  Pop-Location
}
