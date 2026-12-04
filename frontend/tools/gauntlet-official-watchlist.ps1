$ErrorActionPreference = "Stop"
$frontendRoot = Split-Path -Parent $PSScriptRoot
Push-Location $frontendRoot

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$ArgumentList
  )
  Write-Host "`n=== $Label ===" -ForegroundColor Cyan
  & $FilePath @ArgumentList
  if ($LASTEXITCODE -ne 0) { throw "$Label failed with exit code $LASTEXITCODE" }
}

function Invoke-ExpectedTestFailure {
  param([Parameter(Mandatory = $true)][string]$Label, [Parameter(Mandatory = $true)][string[]]$Tests)
  Write-Host "`n=== Mutation control: $Label ===" -ForegroundColor Cyan
  & node.exe --require ./.test-build/tests/shims/ky.js --test @Tests
  if ($LASTEXITCODE -eq 0) { throw "$Label mutation survived; its regression test did not catch it." }
  Write-Host "Expected failure observed: $Label mutation was killed." -ForegroundColor Green
}

function Invoke-Mutation {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][string]$Anchor,
    [Parameter(Mandatory = $true)][string]$Replacement,
    [Parameter(Mandatory = $true)][string[]]$Tests
  )
  $original = [System.IO.File]::ReadAllText($Path)
  if (-not $original.Contains($Anchor)) { throw "$Label mutation anchor was not found exactly." }
  $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
  try {
    [System.IO.File]::WriteAllText($Path, $original.Replace($Anchor, $Replacement), $utf8NoBom)
    Invoke-CheckedCommand "Compile $Label mutation" "npm.cmd" @("run", "test:build")
    Invoke-ExpectedTestFailure $Label $Tests
  }
  finally {
    [System.IO.File]::WriteAllText($Path, $original, $utf8NoBom)
  }
}

try {
  Invoke-CheckedCommand "Compile all tests" "npm.cmd" @("run", "test:build")
  $testRoot = Join-Path $frontendRoot ".test-build/tests"
  $testFiles = Get-ChildItem $testRoot -Filter "*.test.js" -Recurse |
    Sort-Object FullName |
    ForEach-Object { ".test-build/tests/" + $_.FullName.Substring($testRoot.Length + 1).Replace("\", "/") }
  if ($testFiles.Count -eq 0) { throw "No compiled tests were found." }
  Write-Host "`n=== Run all compiled tests ===" -ForegroundColor Cyan
  $testOutput = & node.exe --require ./.test-build/tests/shims/ky.js --test @testFiles 2>&1
  $testExitCode = $LASTEXITCODE
  $testOutput | Where-Object {
    $_ -match '^ℹ (tests|pass|fail|cancelled|skipped|todo) ' -or
    $_ -match 'no tsconfig reintroduces options TypeScript 7 removed'
  } | ForEach-Object { Write-Host $_ }
  if ($testExitCode -ne 0) {
    $testText = $testOutput -join "`n"
    $knownBaseline =
      $testText.Contains("no tsconfig reintroduces options TypeScript 7 removed") -and
      $testText -match "(?m)^ℹ fail 1$" -and
      $testText -match "(?m)^ℹ pass \d+$"
    if (-not $knownBaseline) { throw "Full suite failed outside its one recorded TypeScript configuration baseline." }
    Write-Host "Known baseline only: TypeScript 7 moduleResolution architecture assertion." -ForegroundColor Yellow
  }

  $chartTest = @("./.test-build/tests/chart/marketSymbols.test.js")
  $watchlistTest = @("./.test-build/tests/watchlist/officialDefaultWatchlist.test.js")
  $tradeTest = @("./.test-build/tests/trade/binancePreviewExecutionGuard.test.js")
  $symbolsPath = Join-Path $frontendRoot "src/services/market-data/symbols.ts"
  $watchlistPath = Join-Path $frontendRoot "src/store/watchlistStore.ts"
  $providerPath = Join-Path $frontendRoot "src/services/market-data/providers/BinanceProvider.ts"
  $mt5StorePath = Join-Path $frontendRoot "src/store/mt5Store.ts"

  Invoke-Mutation $symbolsPath "development-only preview gate" `
    '  return isDevelopment ? [{ ...BINANCE_BTCUSDT_PREVIEW }] : [];' `
    '  return [{ ...BINANCE_BTCUSDT_PREVIEW }];' $chartTest
  Invoke-Mutation $watchlistPath "existing user-list selection preservation" `
    '      official && !requestedActiveList?.symbols.length' `
    '      official' $watchlistTest
  Invoke-Mutation $providerPath "canonical Binance symbol routing" `
    '    const s = (getMarketSymbol(sub.symbol)?.providerSymbol ?? sub.symbol).toLowerCase();' `
    '    const s = sub.symbol.toLowerCase();' $chartTest

  $mt5Original = [System.IO.File]::ReadAllText($mt5StorePath)
  $providerGuard = '    const providerError =\r?\n      marketSymbol\?\.provider === "mt5"\r?\n        \? null\r?\n        : `\$\{order\.chartSymbol\} is not an MT5 market symbol; no order was sent\.`;'
  if ([regex]::Matches($mt5Original, $providerGuard).Count -ne 1) { throw "MT5 provider guard mutation anchor count was not one." }
  $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
  try {
    $mutated = [regex]::Replace($mt5Original, $providerGuard, '    const providerError = null;', 1)
    [System.IO.File]::WriteAllText($mt5StorePath, $mutated, $utf8NoBom)
    Invoke-CheckedCommand "Compile MT5 provider guard mutation" "npm.cmd" @("run", "test:build")
    Invoke-ExpectedTestFailure "Binance to MT5 execution guard" $tradeTest
  }
  finally {
    [System.IO.File]::WriteAllText($mt5StorePath, $mt5Original, $utf8NoBom)
  }

  Invoke-CheckedCommand "Compile restored source" "npm.cmd" @("run", "test:build")
  Invoke-CheckedCommand "Focused feature tests" "node.exe" @(
    "--require", "./.test-build/tests/shims/ky.js", "--test",
    "./.test-build/tests/chart/marketSymbols.test.js",
    "./.test-build/tests/watchlist/officialDefaultWatchlist.test.js",
    "./.test-build/tests/trade/binancePreviewExecutionGuard.test.js"
  )
  Invoke-CheckedCommand "TypeScript typecheck" "npm.cmd" @("run", "typecheck")
  Invoke-CheckedCommand "ESLint" "npm.cmd" @("run", "lint")
  Write-Host "`nBrowser verification is recorded in docs/EVIDENCE-官方默认自选列表-Binance-BTCUSDT-20261010.md." -ForegroundColor Green
}
finally {
  Pop-Location
}
