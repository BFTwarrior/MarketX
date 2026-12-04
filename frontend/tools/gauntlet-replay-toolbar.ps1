$ErrorActionPreference = "Stop"

$frontendRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$hadPlaywrightPort = Test-Path Env:PLAYWRIGHT_PORT
$previousPlaywrightPort = $env:PLAYWRIGHT_PORT
$replayToolbarPath = Join-Path $frontendRoot "src\components\replay\ReplayFloatingToolbar.tsx"
$timingMenuPath = Join-Path $frontendRoot "src\components\replay\ReplayTimingMenu.tsx"
$npxCommand = (Get-Command npx.cmd -ErrorAction Stop).Source
$nextConfigPath = Join-Path $frontendRoot "next.config.mjs"
$originalNextConfig = [IO.File]::ReadAllText($nextConfigPath)
$originalNextConfigHash = (Get-FileHash -LiteralPath $nextConfigPath -Algorithm SHA256).Hash
$timestamp = [DateTime]::UtcNow.ToString("yyyyMMddTHHmmssfffZ")
$outputRoot = Join-Path $frontendRoot ".replay-toolbar-gauntlet-$timestamp"
$outputRootFull = [IO.Path]::GetFullPath($outputRoot)
$frontendRootFull = [IO.Path]::GetFullPath($frontendRoot).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
if (-not $outputRootFull.StartsWith($frontendRootFull, [StringComparison]::OrdinalIgnoreCase)) {
  throw "Unsafe Playwright output path: $outputRootFull"
}
if (Test-Path -LiteralPath $outputRootFull) { throw "Refusing to reuse existing test output: $outputRootFull" }

function Assert-CommandSuccess {
  param([string]$Name, [int]$ExitCode)
  if ($ExitCode -ne 0) { throw "$Name failed with exit code $ExitCode" }
}

function Invoke-Checked {
  param([string]$Name, [scriptblock]$Command)
  Write-Host "`n=== $Name ==="
  & $Command
  Assert-CommandSuccess -Name $Name -ExitCode $LASTEXITCODE
}

function Invoke-VisualMutation {
  param(
    [string]$Name,
    [string]$Path,
    [string]$Before,
    [string]$After,
    [string]$FailureMarker
  )

  $original = [IO.File]::ReadAllText($Path)
  $matches = [regex]::Matches($original, [regex]::Escape($Before)).Count
  if ($matches -ne 1) { throw "$Name expected one unique mutation anchor, found $matches" }
  $originalHash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
  $changed = $original.Replace($Before, $After)
  [IO.File]::WriteAllText($Path, $changed, [Text.UTF8Encoding]::new($false))

  try {
    Write-Host "`n=== Mutation negative control: $Name ==="
    $caseOutput = Join-Path $outputRoot ($Name -replace "[^A-Za-z0-9-]", "-")
    $casePrefix = Join-Path $outputRoot ($Name -replace "[^A-Za-z0-9-]", "-")
    $stdoutPath = "$casePrefix.stdout.log"
    $stderrPath = "$casePrefix.stderr.log"
    $process = Start-Process -FilePath $npxCommand `
      -ArgumentList @("playwright", "test", "tests/browser/replayToolbarParity.spec.ts", "--trace", "off", "--output", $caseOutput) `
      -WorkingDirectory $frontendRoot -Wait -PassThru -NoNewWindow `
      -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    $exitCode = $process.ExitCode
    $stdout = if (Test-Path -LiteralPath $stdoutPath) { [IO.File]::ReadAllText($stdoutPath) } else { "" }
    $stderr = if (Test-Path -LiteralPath $stderrPath) { [IO.File]::ReadAllText($stderrPath) } else { "" }
    $transcript = "$stdout`n$stderr"
    Write-Output $transcript
    if ($exitCode -eq 0) { throw "$Name survived: browser parity spec unexpectedly passed" }
    if ($transcript -notmatch "1 failed" -or $transcript -notmatch "Error: expect\(received\)") {
      throw "$Name failed outside a Playwright assertion; this is not a valid mutation kill"
    }
    if ($FailureMarker -and $transcript -notmatch [regex]::Escape($FailureMarker)) {
      throw "$Name failed, but the expected assertion marker '$FailureMarker' was absent"
    }
    Write-Host "MUTATION_KILLED: $Name"
  }
  finally {
    [IO.File]::WriteAllText($Path, $original, [Text.UTF8Encoding]::new($false))
    $restoredHash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
    if ($restoredHash -ne $originalHash) { throw "$Name failed to restore source bytes" }
    Write-Host "MUTATION_RESTORED: $Name ($restoredHash)"
  }
}

try {
  New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null

  # The isolated checkout's node_modules junction points to the source checkout.
  # Temporarily widen Turbopack's filesystem root to their shared project parent.
  $rootAnchor = "  reactStrictMode: false,"
  if ([regex]::Matches($originalNextConfig, [regex]::Escape($rootAnchor)).Count -ne 1) {
    throw "Could not find one Turbopack root insertion anchor in next.config.mjs"
  }
  $testNextConfig = $originalNextConfig.Replace(
    $rootAnchor,
    "$rootAnchor`n  turbopack: { root: path.resolve(frontendDir, `"../../..`") },"
  )
  [IO.File]::WriteAllText($nextConfigPath, $testNextConfig, [Text.UTF8Encoding]::new($false))

  # Checker negative control: prove the shared non-zero exit guard rejects a failed process.
  Write-Host "=== Gate negative control ==="
  & node -e "process.exit(37)"
  $negativeCode = $LASTEXITCODE
  if ($negativeCode -ne 37) { throw "Negative-control process returned $negativeCode, expected 37" }
  try {
    Assert-CommandSuccess -Name "negative-control node process" -ExitCode $negativeCode
    throw "Gate negative control was accepted unexpectedly"
  }
  catch {
    if ($_.Exception.Message -eq "Gate negative control was accepted unexpectedly") { throw }
    Write-Host "NEGATIVE_CONTROL_REJECTED: exit code $negativeCode"
  }

  Invoke-Checked "Replay unit and viewport tests" { npm run test:replay }
  Invoke-Checked "Randomized replay test build" { npm run test:build }
  Invoke-Checked "Replay suite randomized order (seed 20261019)" {
    node --test --test-randomize --test-random-seed=20261019 .test-build/tests/replay/*.test.js .test-build/tests/chart/replayViewport.test.js
  }
  Invoke-Checked "Replay toolbar event contract" { npm run check:replay-toolbar-events }
  Invoke-Checked "TypeScript typecheck" { npm run typecheck }
  Invoke-Checked "ESLint" { npm run lint -- --no-warn-ignored }

  $env:PLAYWRIGHT_PORT = "3127"
  $browserOutput = Join-Path $outputRoot "browser-final"
  Invoke-Checked "Browser parity specification" {
    npx playwright test tests/browser/replayToolbarParity.spec.ts --trace off --output $browserOutput
  }

  Invoke-VisualMutation `
    -Name "font-stack" `
    -Path $replayToolbarPath `
    -Before "-apple-system, BlinkMacSystemFont, `"Trebuchet MS`", Roboto, Ubuntu, sans-serif" `
    -After "Arial, sans-serif" `
    -FailureMarker "Arial"
  Invoke-VisualMutation `
    -Name "button-height" `
    -Path $timingMenuPath `
    -Before "h-[38px] w-[119px]" `
    -After "h-[39px] w-[119px]" `
    -FailureMarker "119, 38"
  Invoke-VisualMutation `
    -Name "menu-horizontal-anchor" `
    -Path $timingMenuPath `
    -Before "alignOffset={compact ? 97 : 0}" `
    -After "alignOffset={compact ? 96 : 0}" `
    -FailureMarker "97"

}
finally {
  if ($hadPlaywrightPort) { $env:PLAYWRIGHT_PORT = $previousPlaywrightPort }
  else { Remove-Item Env:PLAYWRIGHT_PORT -ErrorAction SilentlyContinue }
  [IO.File]::WriteAllText($nextConfigPath, $originalNextConfig, [Text.UTF8Encoding]::new($false))
  $restoredNextConfigHash = (Get-FileHash -LiteralPath $nextConfigPath -Algorithm SHA256).Hash
  if ($restoredNextConfigHash -ne $originalNextConfigHash) { throw "Temporary next.config.mjs change was not restored" }
  if (Test-Path -LiteralPath $outputRootFull) {
    $resolvedOutput = (Resolve-Path -LiteralPath $outputRootFull).Path
    if (-not $resolvedOutput.StartsWith($frontendRootFull, [StringComparison]::OrdinalIgnoreCase)) {
      throw "Refusing to remove output outside frontend workspace: $resolvedOutput"
    }
    Remove-Item -LiteralPath $resolvedOutput -Recurse -Force
  }
}

$sourceFiles = @(git -C $frontendRoot ls-files --cached --others --exclude-standard)
if ($LASTEXITCODE -ne 0) { throw "Could not enumerate frontend source files for the source-state hash" }
if ($sourceFiles.Count -eq 0) { throw "Frontend source-state hash received an empty file list" }

$sourceStateEntries = [System.Collections.Generic.List[string]]::new()
foreach ($relativePath in $sourceFiles | Sort-Object -CaseSensitive) {
  if ([string]::IsNullOrWhiteSpace($relativePath)) { throw "Frontend source-state hash received an empty path" }
  $sourcePath = Join-Path $frontendRoot $relativePath
  if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
    throw "Frontend source-state hash could not read listed file: $relativePath"
  }
  $fileHash = (Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash.ToLowerInvariant()
  $sourceStateEntries.Add("$relativePath`t$fileHash")
}

$sourceStateManifest = [string]::Join("`n", $sourceStateEntries) + "`n"
$sourceStateHasher = [System.Security.Cryptography.SHA256]::Create()
try {
  $sourceStateBytes = [System.Text.Encoding]::UTF8.GetBytes($sourceStateManifest)
  $sourceTreeHash = [BitConverter]::ToString($sourceStateHasher.ComputeHash($sourceStateBytes)).Replace("-", "").ToLowerInvariant()
}
finally {
  $sourceStateHasher.Dispose()
}

Write-Host "SOURCE_TREE_SCOPE: frontend tracked and non-ignored untracked files"
Write-Host "SOURCE_TREE_FILES: $($sourceFiles.Count)"
Write-Host "SOURCE_TREE_SHA256: $sourceTreeHash"
Write-Host "`nGAUNTLET_PASSED: replay toolbar UI parity checks completed"
