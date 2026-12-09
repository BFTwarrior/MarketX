$ErrorActionPreference = "Stop"
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

$script:EdgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$script:AppUrlBase = "http://127.0.0.1:1420/?marketxAgentSession="
$script:TokenPattern = "^[0-9a-f]{32}$"
$script:ProfileRoot = Join-Path $env:LOCALAPPDATA "MarketX\AgentControl\profiles"

function Get-Session([string]$token) {
    if ([string]::IsNullOrWhiteSpace($token) -or $token -cnotmatch $script:TokenPattern) { throw "invalid_session_token" }
    if (-not (Test-Path -LiteralPath $script:EdgePath -PathType Leaf)) { throw "fixed_edge_executable_missing" }
    if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { throw "local_profile_root_unavailable" }
    $profile = Join-Path $script:ProfileRoot $token
    $url = $script:AppUrlBase + $token
    return [ordered]@{ token = $token; profile = $profile; url = $url; appArg = "--app=" + $url; profileArg = "--user-data-dir=" + $profile }
}

function Get-ProcessesForSession($session) {
    $all = @(Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'")
    $matching = @()
    foreach ($process in $all) {
        if ([string]$process.ExecutablePath -ine $script:EdgePath) { continue }
        $commandLine = [string]$process.CommandLine
        if ([string]::IsNullOrWhiteSpace($commandLine)) { continue }
        if ($commandLine.IndexOf($session.profile, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        $matching += $process
    }
    return $matching
}

function Get-SessionWindowProcessIds($session) {
    $browser = Get-UniqueSessionBrowser $session
    if ($null -eq $browser) { return [int[]]@() }
    $profileProcesses = @(Get-ProcessesForSession $session)
    $included = New-Object System.Collections.Generic.HashSet[int]
    [void]$included.Add([int]$browser.ProcessId)
    $changed = $true
    while ($changed) {
        $changed = $false
        foreach ($process in $profileProcesses) {
            $processId = [int]$process.ProcessId
            $parentId = [int]$process.ParentProcessId
            if (-not $included.Contains($processId) -and $included.Contains($parentId)) {
                [void]$included.Add($processId)
                $changed = $true
            }
        }
    }
    return [int[]]@($included | Sort-Object)
}

function Get-SessionBrowserProcesses($session) {
    return @(Get-ProcessesForSession $session | Where-Object {
        $commandLine = [string]$_.CommandLine
        $commandLine.IndexOf($session.appArg, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        $commandLine -notmatch "(^|\s)--type="
    })
}

function Get-UniqueSessionBrowser($session) {
    $matches = @(Get-SessionBrowserProcesses $session)
    if ($matches.Count -gt 1) { throw "marketx_edge_process_ambiguous" }
    if ($matches.Count -eq 0) { return $null }
    return $matches[0]
}

function Assert-LocalServer {
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:1420/" -UseBasicParsing -TimeoutSec 3
        if ([int]$response.StatusCode -lt 200 -or [int]$response.StatusCode -ge 400) { throw "marketx_vite_server_unavailable" }
    } catch { throw "marketx_vite_server_unavailable" }
}

function Start-Session($session) {
    $existing = Get-UniqueSessionBrowser $session
    if ($null -ne $existing) {
        return [ordered]@{ started = $false; running = $true; processId = [int]$existing.ProcessId; windowProcessIds = [int[]](Get-SessionWindowProcessIds $session) }
    }
    Assert-LocalServer
    $existingProfileProcesses = @(Get-ProcessesForSession $session)
    if ($existingProfileProcesses.Count -gt 0) { throw "isolated_edge_profile_not_clean" }
    $arguments = @(
        ('"' + $session.appArg + '"'),
        ('"' + $session.profileArg + '"'),
        "--no-first-run",
        "--no-default-browser-check"
    )
    $started = Start-Process -FilePath $script:EdgePath -ArgumentList $arguments -PassThru -WindowStyle Normal
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 200
        $browser = Get-UniqueSessionBrowser $session
        if ($null -ne $browser) {
            return [ordered]@{ started = $true; running = $true; processId = [int]$browser.ProcessId; windowProcessIds = [int[]](Get-SessionWindowProcessIds $session) }
        }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "marketx_edge_start_timeout"
}

function Stop-Session($session) {
    $browser = Get-UniqueSessionBrowser $session
    $processes = @(Get-ProcessesForSession $session)
    if ($processes.Count -eq 0) { return [ordered]@{ stopped = $false; running = $false } }
    if ($null -eq $browser) { throw "marketx_edge_session_identity_unverified" }
    $ids = @(Get-SessionWindowProcessIds $session)
    foreach ($id in $ids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        Start-Sleep -Milliseconds 150
        $remaining = @($ids | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
        if ($remaining.Count -eq 0) { return [ordered]@{ stopped = $true; running = $false } }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "marketx_edge_stop_timeout"
}

function Invoke-Request($request) {
    $args = $request.arguments
    $session = Get-Session ([string]$args.sessionToken)
    switch ([string]$request.operation) {
        "start_marketx_edge" { return (Start-Session $session) }
        "get_marketx_edge" {
            $browser = Get-UniqueSessionBrowser $session
            if ($null -eq $browser) { return [ordered]@{ running = $false; processId = $null; windowProcessIds = @() } }
            return [ordered]@{ running = $true; processId = [int]$browser.ProcessId; windowProcessIds = [int[]](Get-SessionWindowProcessIds $session) }
        }
        "stop_marketx_edge" { return (Stop-Session $session) }
        default { throw "edge_launcher_operation_not_allowed" }
    }
}

try {
    $line = [Console]::In.ReadLine()
    if ([string]::IsNullOrWhiteSpace($line)) { throw "request_required" }
    $request = ConvertFrom-Json -InputObject $line
    $result = Invoke-Request $request
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject $result -Depth 8 -Compress))
} catch {
    $message = $_.Exception.Message
    if ([string]::IsNullOrWhiteSpace($message)) { $message = "edge_launcher_error" }
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject ([ordered]@{ error = $message }) -Compress))
    exit 1
}
