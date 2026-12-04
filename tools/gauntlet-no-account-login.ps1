$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $repoRoot "frontend"
$backendDir = Join-Path $repoRoot "backend"
$failures = [System.Collections.Generic.List[string]]::new()

function Invoke-LoggedCheck {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][string]$Command,
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [Parameter(Mandatory = $true)][string]$WorkingDirectory
  )

  Write-Host "== $Name =="
  Push-Location -LiteralPath $WorkingDirectory
  try {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
      $script:failures.Add("$Name exited with code $LASTEXITCODE")
    }
  }
  finally {
    Pop-Location
  }
}

function Require-SourceText {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Needle
  )

  if (-not (Select-String -LiteralPath $Path -SimpleMatch -Pattern $Needle -Quiet)) {
    $script:failures.Add("Missing required source boundary: $Needle in $Path")
  }
}

function Reject-SourceText {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Needle
  )

  if (Select-String -LiteralPath $Path -SimpleMatch -Pattern $Needle -Quiet) {
    $script:failures.Add("Forbidden source text remains: $Needle in $Path")
  }
}

Write-Host "== Source boundaries =="
$removedAuthFiles = @(
  "src/components/auth/AuthControl.tsx",
  "src/components/auth/SignInButton.tsx",
  "src/components/auth/UserMenu.tsx",
  "src/components/auth/GoogleIcon.tsx",
  "src/services/auth/firebaseAuth.ts",
  "src/services/auth/browserAuthPolicy.ts",
  "src/services/auth/terminalAccount.ts"
)
foreach ($relativePath in $removedAuthFiles) {
  $path = Join-Path $frontendDir $relativePath
  if (Test-Path -LiteralPath $path) {
    $failures.Add("Removed account-auth module still exists: $relativePath")
  }
}

$frontendAuthFiles = @(
  (Join-Path $frontendDir "src/components/toolbar/TopToolbar.tsx"),
  (Join-Path $frontendDir "src/components/mobile/MobileAccountWorkspace.tsx"),
  (Join-Path $frontendDir "src/hooks/useAuthSession.ts"),
  (Join-Path $frontendDir "src/services/firebase/client.ts"),
  (Join-Path $frontendDir "src/services/auth/authClient.ts")
)
foreach ($path in $frontendAuthFiles) {
  foreach ($needle in @("signInWithPopup", "signInWithRedirect", "GoogleAuthProvider", "signInWithGoogle")) {
    Reject-SourceText -Path $path -Needle $needle
  }
}

Require-SourceText -Path (Join-Path $frontendDir "src/services/firebase/client.ts") -Needle "getMessaging"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/auth/handler.go") -Needle 'g.Post("/guest", rateLimit, h.guest)'
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/auth/handler.go") -Needle "guestOriginAllowed"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/users/repo.go") -Needle "CreateGuestUserAndSession"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/users/repo.go") -Needle "r.pool.Begin(ctx)"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/users/repo.go") -Needle "defer tx.Rollback(ctx)"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/db/queries/users.sql") -Needle "AND is_guest = false"
Require-SourceText -Path (Join-Path $repoRoot "backend/internal/auth/middleware.go") -Needle "RequireAuth"
Require-SourceText -Path (Join-Path $repoRoot "backend/migrations/0043_guest_accounts.up.sql") -Needle "ADD COLUMN is_guest"
Require-SourceText -Path (Join-Path $repoRoot "backend/migrations/0043_guest_accounts.down.sql") -Needle "DROP COLUMN IF EXISTS is_guest"

Invoke-LoggedCheck -Name "Frontend application typecheck" -Command "npm" -Arguments @("run", "typecheck") -WorkingDirectory $frontendDir
Invoke-LoggedCheck -Name "Frontend test compilation" -Command "npm" -Arguments @("run", "test:build") -WorkingDirectory $frontendDir

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCommand) {
  $compiledTests = @(
    ".test-build/tests/ui/apiClientSessionRecovery.test.js",
    ".test-build/tests/ui/requestSecurity.test.js",
    ".test-build/tests/ui/errorMessages.test.js",
    ".test-build/tests/alerts/pushRequest.test.js",
    ".test-build/tests/alerts/pushWorkspaceGate.test.js",
    ".test-build/tests/replay/replayErrorMessage.test.js",
    ".test-build/tests/trade/executionSessionReset.test.js"
  )
  Invoke-LoggedCheck -Name "Guest session, push, replay, and identity tests" -Command $nodeCommand.Source -Arguments (@("--test") + $compiledTests) -WorkingDirectory $frontendDir
}
else {
  $failures.Add("Node.js is unavailable; compiled UI tests could not run")
}

$goCommand = Get-Command go -ErrorAction SilentlyContinue
if ($goCommand) {
  Invoke-LoggedCheck -Name "Backend Go tests" -Command $goCommand.Source -Arguments @("test", "./...") -WorkingDirectory $backendDir
}
else {
  $failures.Add("Go compiler is unavailable; backend tests are NOT_TESTED")
}

if ($failures.Count -gt 0) {
  Write-Error ("Gauntlet incomplete or failed:`n - " + ($failures -join "`n - "))
  exit 1
}

Write-Host "All static, frontend, and backend checks passed. This does not replace browser acceptance."
