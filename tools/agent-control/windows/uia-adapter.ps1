$ErrorActionPreference = "Stop"
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)]
public struct MarketXWindowRect {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
}
[StructLayout(LayoutKind.Sequential)]
public struct MarketXPoint {
    public int X;
    public int Y;
}
public static class MarketXNativeInput {
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool GetWindowRect(IntPtr windowHandle, out MarketXWindowRect rect);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool GetClientRect(IntPtr windowHandle, out MarketXWindowRect rect);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool ClientToScreen(IntPtr windowHandle, ref MarketXPoint point);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern IntPtr WindowFromPoint(MarketXPoint point);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern IntPtr GetAncestor(IntPtr windowHandle, uint flags);
    public static IntPtr RootWindowAt(int x, int y) {
        IntPtr child = WindowFromPoint(new MarketXPoint { X = x, Y = y });
        return GetAncestor(child, 2);
    }
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool SetForegroundWindow(IntPtr windowHandle);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool ShowWindow(IntPtr windowHandle, int command);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool IsIconic(IntPtr windowHandle);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool IsWindowVisible(IntPtr windowHandle);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool PrintWindow(IntPtr windowHandle, IntPtr deviceContext, uint flags);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);
}
'@

$script:MarketXTitle = "Market X"
$script:ApprovedClickIds = @(
    "marketx.agent.symbol-search-button",
    "marketx.agent.symbol-search-input",
    "marketx.agent.profile-menu-button",
    "marketx.agent.theme-toggle"
)
$script:ApprovedValueIds = @("marketx.agent.symbol-search-input")
$script:ApprovedSelectIds = @()
$script:ApprovedActionIds = @($script:ApprovedClickIds + $script:ApprovedValueIds + $script:ApprovedSelectIds | Select-Object -Unique)
$script:TrueCondition = [System.Windows.Automation.Condition]::TrueCondition

function Get-VerifiedEdgeProcessSet([string]$token) {
    $edgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    $profilePath = Join-Path $env:LOCALAPPDATA ("MarketX\AgentControl\profiles\" + $token)
    $appArg = "--app=http://127.0.0.1:1420/?marketxAgentSession=" + $token
    $profileProcesses = @(Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" | Where-Object {
        [string]$_.ExecutablePath -ieq $edgePath -and
        -not [string]::IsNullOrWhiteSpace([string]$_.CommandLine) -and
        ([string]$_.CommandLine).IndexOf($profilePath, [StringComparison]::OrdinalIgnoreCase) -ge 0
    })
    $mainProcesses = @($profileProcesses | Where-Object {
        ([string]$_.CommandLine).IndexOf($appArg, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        ([string]$_.CommandLine) -notmatch "(^|\s)--type="
    })
    if ($mainProcesses.Count -ne 1) { throw "managed_edge_process_identity_mismatch" }
    $included = New-Object System.Collections.Generic.HashSet[int]
    [void]$included.Add([int]$mainProcesses[0].ProcessId)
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
    return [ordered]@{ browserProcessId = [int]$mainProcesses[0].ProcessId; processIds = [int[]]@($included | Sort-Object) }
}

function Set-SessionIdentity($requestArgs) {
    $token = [string]$requestArgs.sessionToken
    $browserProcessId = [int]$requestArgs.browserProcessId
    $windowProcessIds = @($requestArgs.windowProcessIds | ForEach-Object { [int]$_ })
    if ($token -cnotmatch "^[0-9a-f]{32}$") { throw "invalid_session_token" }
    if ($browserProcessId -le 0) { throw "invalid_process_id" }
    if ($windowProcessIds.Count -eq 0 -or $windowProcessIds.Count -gt 100) { throw "invalid_process_set" }
    if ($windowProcessIds | Where-Object { $_ -le 0 }) { throw "invalid_process_set" }
    if (@($windowProcessIds | Sort-Object -Unique).Count -ne $windowProcessIds.Count) { throw "invalid_process_set" }
    if ($windowProcessIds -notcontains $browserProcessId) { throw "browser_process_not_in_profile_set" }
    $verified = Get-VerifiedEdgeProcessSet $token
    if ($verified.browserProcessId -ne $browserProcessId) { throw "managed_edge_process_identity_mismatch" }
    $currentProcessIds = @($verified.processIds)
    $authorizedProcessIds = @($windowProcessIds | Where-Object { $currentProcessIds -contains $_ } | Sort-Object -Unique)
    if ($authorizedProcessIds -notcontains $browserProcessId) { throw "managed_edge_process_identity_mismatch" }
    $script:SessionToken = $token
    $script:BrowserProcessId = $browserProcessId
    $script:WindowProcessIds = [int[]]$authorizedProcessIds
}

function Get-MarketXWindows {
    if ($script:BrowserProcessId -le 0 -or $script:WindowProcessIds.Count -eq 0) {
        throw "managed_dev_session_required"
    }
    $desktop = [System.Windows.Automation.AutomationElement]::RootElement
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Window
    )
    $windows = $desktop.FindAll([System.Windows.Automation.TreeScope]::Children, $condition)
    $result = @()
    foreach ($element in $windows) {
        try {
            if ($element.Current.Name -ceq $script:MarketXTitle -and
                $script:WindowProcessIds -contains [int]$element.Current.ProcessId) {
                $result += $element
            }
        } catch {
            continue
        }
    }
    return $result
}

function Convert-SafeBound([double]$value, [bool]$isSize) {
    if ([double]::IsNaN($value) -or [double]::IsInfinity($value)) { return 0 }
    if ($isSize -and $value -lt 0) { return 0 }
    if ($value -gt [int]::MaxValue) { return [int]::MaxValue }
    if ($value -lt [int]::MinValue) { return [int]::MinValue }
    if ($isSize) { return [int][Math]::Ceiling($value) }
    return [int][Math]::Floor($value)
}

function Get-NativeWindowBounds([int]$windowHandle) {
    $rect = New-Object MarketXWindowRect
    $ok = [MarketXNativeInput]::GetWindowRect([IntPtr]$windowHandle, [ref]$rect)
    if (-not $ok) { throw "window_bounds_unavailable" }
    return [ordered]@{
        x = [int]$rect.Left
        y = [int]$rect.Top
        width = [Math]::Max(0, [int]($rect.Right - $rect.Left))
        height = [Math]::Max(0, [int]($rect.Bottom - $rect.Top))
    }
}

function Get-NativeClientBounds([int]$windowHandle) {
    $rect = New-Object MarketXWindowRect
    $ok = [MarketXNativeInput]::GetClientRect([IntPtr]$windowHandle, [ref]$rect)
    if (-not $ok) { throw "window_client_bounds_unavailable" }
    $width = [int]($rect.Right - $rect.Left)
    $height = [int]($rect.Bottom - $rect.Top)
    if ($width -le 0 -or $height -le 0 -or $width -gt 6000 -or $height -gt 6000) { throw "invalid_window_client_bounds" }
    return [ordered]@{ x = 0; y = 0; width = $width; height = $height }
}

function Get-WindowProjection($element) {
    $current = $element.Current
    $windowHandle = [int]$current.NativeWindowHandle
    return [ordered]@{
        found = $true
        windowHandle = $windowHandle
        processId = [int]$current.ProcessId
        name = $current.Name
        bounds = Get-NativeWindowBounds $windowHandle
        clientBounds = Get-NativeClientBounds $windowHandle
    }
}

function Get-VerifiedWindow([int]$windowHandle, [int]$expectedProcessId) {
    if ($windowHandle -le 0) { throw "invalid_window_handle" }
    if ($expectedProcessId -le 0 -or $script:WindowProcessIds -notcontains $expectedProcessId) {
        throw "invalid_process_id"
    }
    $sessionWindows = @(Get-MarketXWindows)
    if ($sessionWindows.Count -ne 1) { throw "marketx_window_ambiguous" }
    $matches = @($sessionWindows | Where-Object {
        [int]$_.Current.NativeWindowHandle -eq $windowHandle -and
        [int]$_.Current.ProcessId -eq $expectedProcessId
    })
    if ($matches.Count -ne 1) { throw "marketx_window_identity_mismatch" }
    return $matches[0]
}

function Activate-MarketXWindow([int]$windowHandle, [int]$processId) {
    $window = Get-VerifiedWindow $windowHandle $processId
    [void][MarketXNativeInput]::ShowWindow([IntPtr]$windowHandle, 9)
    [void][MarketXNativeInput]::SetForegroundWindow([IntPtr]$windowHandle)
    Start-Sleep -Milliseconds 100
    $isForeground = ([int][MarketXNativeInput]::GetForegroundWindow() -eq $windowHandle)
    return [ordered]@{ activated = $true; isForeground = $isForeground }
}

function Get-ElementRole($element) {
    $programmaticName = $element.Current.ControlType.ProgrammaticName
    return ($programmaticName -replace "^ControlType\.", "").ToLowerInvariant()
}

function Get-ElementBounds($element) {
    $rect = $element.Current.BoundingRectangle
    return [ordered]@{
        x = Convert-SafeBound ([double]$rect.X) $false
        y = Convert-SafeBound ([double]$rect.Y) $false
        width = Convert-SafeBound ([double]$rect.Width) $true
        height = Convert-SafeBound ([double]$rect.Height) $true
    }
}

function Get-AccessibleTreeNode($element, [int]$depth, [int]$maxDepth, [ref]$remaining) {
    if ($remaining.Value -le 0) { return $null }
    $remaining.Value -= 1
    $current = $element.Current
    $node = [ordered]@{
        role = Get-ElementRole $element
        name = $current.Name
        automationId = $current.AutomationId
        isEnabled = [bool]$current.IsEnabled
        isOffscreen = [bool]$current.IsOffscreen
        bounds = Get-ElementBounds $element
        children = @()
    }
    if ($depth -ge $maxDepth -or $remaining.Value -le 0) {
        return $node
    }
    $children = @()
    $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetFirstChild($element)
    while ($null -ne $child -and $remaining.Value -gt 0) {
        try {
            $projected = Get-AccessibleTreeNode $child ($depth + 1) $maxDepth $remaining
            if ($null -ne $projected) { $children += $projected }
            $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetNextSibling($child)
        } catch {
            break
        }
    }
    $node.children = @($children)
    return $node
}

function Get-ScopedElements($root) {
    $elements = New-Object System.Collections.Generic.List[object]
    $elements.Add($root)
    $descendants = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $script:TrueCondition)
    $limit = [Math]::Min($descendants.Count, 4000)
    for ($index = 0; $index -lt $limit; $index++) {
        $elements.Add($descendants.Item($index))
    }
    return ,$elements
}

function Find-ExactElement($root, $automationId, $name, $role, [bool]$isAction) {
    if ($isAction) {
        if ([string]::IsNullOrWhiteSpace($automationId) -or
            $script:ApprovedActionIds -cnotcontains $automationId) {
            throw "action_id_not_approved"
        }
    }
    if ([string]::IsNullOrWhiteSpace($automationId) -and
        [string]::IsNullOrWhiteSpace($name) -and
        [string]::IsNullOrWhiteSpace($role)) {
        throw "element_selector_required"
    }
    $matches = @()
    foreach ($element in (Get-ScopedElements $root)) {
        try {
            $current = $element.Current
            if (-not [string]::IsNullOrWhiteSpace($automationId) -and
                $current.AutomationId -cne $automationId) { continue }
            if (-not [string]::IsNullOrWhiteSpace($name) -and
                $current.Name -cne $name) { continue }
            if (-not [string]::IsNullOrWhiteSpace($role) -and
                (Get-ElementRole $element) -cne $role) { continue }
            if ($element -ne $root) { $matches += $element }
        } catch {
            continue
        }
    }
    if ($matches.Count -eq 0) { throw "element_not_found" }
    if ($matches.Count -gt 1) { throw "element_ambiguous" }
    return $matches[0]
}

function Invoke-AccessibleClick($element) {
    if (-not $element.Current.IsEnabled) { throw "element_disabled" }
    if ($element.Current.IsOffscreen) { throw "element_offscreen" }
    $pattern = $null
    if ($element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        $pattern.Invoke()
        return
    }
    $pattern = $null
    if ($element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) {
        $pattern.Select()
        return
    }
    $pattern = $null
    if ($element.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
        $pattern.Toggle()
        return
    }
    throw "invoke_pattern_unavailable"
}

function Set-AccessibleValue($element, [string]$value) {
    if (-not $element.Current.IsEnabled) { throw "element_disabled" }
    if ($element.Current.IsPassword) { throw "password_controls_are_not_supported" }
    if ($value.Length -gt 4096) { throw "value_too_long" }
    $pattern = $null
    if (-not $element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
        throw "value_pattern_unavailable"
    }
    if ($pattern.Current.IsReadOnly) { throw "value_is_read_only" }
    $pattern.SetValue($value)
}

function Select-AccessibleOption($combo, [string]$optionName) {
    if ((Get-ElementRole $combo) -cne "combobox") { throw "combobox_id_required" }
    if (-not $combo.Current.IsEnabled) { throw "element_disabled" }
    $expand = $null
    if (-not $combo.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$expand)) {
        throw "expand_collapse_pattern_unavailable"
    }
    if ($expand.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Collapsed) {
        $expand.Expand()
        Start-Sleep -Milliseconds 80
    }
    $options = @()
    foreach ($element in (Get-ScopedElements $combo)) {
        try {
            $current = $element.Current
            $role = Get-ElementRole $element
            if ($element -ne $combo -and $current.Name -ceq $optionName -and
                $role -in @("listitem","menuitem","listboxitem","radiobutton")) {
                $options += $element
            }
        } catch {
            continue
        }
    }
    if ($options.Count -eq 0) { throw "option_not_found" }
    if ($options.Count -gt 1) { throw "option_ambiguous" }
    $item = $options[0]
    $selection = $null
    if (-not $item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selection)) {
        throw "selection_item_pattern_unavailable"
    }
    $selection.Select()
    return [ordered]@{ selected = $optionName }
}

function Test-PointInRect([int]$x, [int]$y, $rect) {
    return ($x -ge 0 -and $y -ge 0 -and $x -lt [int]$rect.width -and $y -lt [int]$rect.height)
}

function Assert-PointerTarget([int]$windowHandle, [int]$processId, [int]$x, [int]$y, [bool]$focusWindow) {
    $window = Get-VerifiedWindow $windowHandle $processId
    if ($focusWindow) {
        [void][MarketXNativeInput]::ShowWindow([IntPtr]$windowHandle, 9)
        [void][MarketXNativeInput]::SetForegroundWindow([IntPtr]$windowHandle)
        Start-Sleep -Milliseconds 80
    }
    if ([int][MarketXNativeInput]::GetForegroundWindow() -ne $windowHandle) {
        throw "marketx_window_not_foreground"
    }
    $bounds = Get-NativeClientBounds $windowHandle
    if (-not (Test-PointInRect $x $y $bounds)) {
        throw "pointer_outside_marketx_client_area"
    }
    $nativePoint = New-Object MarketXPoint
    $nativePoint.X = $x
    $nativePoint.Y = $y
    if (-not [MarketXNativeInput]::ClientToScreen([IntPtr]$windowHandle, [ref]$nativePoint)) {
        throw "pointer_coordinate_conversion_failed"
    }
    $rootWindow = [MarketXNativeInput]::RootWindowAt([int]$nativePoint.X, [int]$nativePoint.Y)
    if ($rootWindow.ToInt64() -ne [long]$windowHandle) {
        throw "pointer_target_not_marketx_window"
    }
    return [ordered]@{
        window = $window
        clientBounds = $bounds
        screenX = [int]$nativePoint.X
        screenY = [int]$nativePoint.Y
    }
}

function Set-VerifiedPointerPosition([int]$windowHandle, [int]$processId, [int]$x, [int]$y, [bool]$focusWindow) {
    $target = Assert-PointerTarget $windowHandle $processId $x $y $focusWindow
    if (-not [MarketXNativeInput]::SetCursorPos([int]$target.screenX, [int]$target.screenY)) {
        throw "pointer_move_failed"
    }
    [void](Assert-PointerTarget $windowHandle $processId $x $y $false)
    return $target
}

function Invoke-VerifiedButtonClick([int]$windowHandle, [int]$processId, [int]$x, [int]$y, [uint32]$downFlag, [uint32]$upFlag, [int]$count) {
    for ($index = 0; $index -lt $count; $index++) {
        [void](Assert-PointerTarget $windowHandle $processId $x $y ($index -eq 0))
        [MarketXNativeInput]::mouse_event($downFlag, 0, 0, 0, [UIntPtr]::Zero)
        try {
            Start-Sleep -Milliseconds 30
            [void](Assert-PointerTarget $windowHandle $processId $x $y $false)
        } finally {
            [MarketXNativeInput]::mouse_event($upFlag, 0, 0, 0, [UIntPtr]::Zero)
        }
        if ($index -lt ($count - 1)) { Start-Sleep -Milliseconds 70 }
    }
}

function Invoke-PointerAction($requestArgs) {
    $action = [string]$requestArgs.action
    if ($action -notin @("move","click","double_click","right_click","drag","wheel")) { throw "pointer_action_not_allowed" }
    $windowHandle = [int]$requestArgs.windowHandle
    $processId = [int]$requestArgs.processId
    $x = [int]$requestArgs.x
    $y = [int]$requestArgs.y
    $endX = if ($null -ne $requestArgs.endX) { [int]$requestArgs.endX } else { 0 }
    $endY = if ($null -ne $requestArgs.endY) { [int]$requestArgs.endY } else { 0 }

    if ($action -eq "move") {
        [void](Set-VerifiedPointerPosition $windowHandle $processId $x $y $true)
    } elseif ($action -eq "click") {
        [void](Set-VerifiedPointerPosition $windowHandle $processId $x $y $true)
        Invoke-VerifiedButtonClick $windowHandle $processId $x $y 0x0002 0x0004 1
    } elseif ($action -eq "double_click") {
        [void](Set-VerifiedPointerPosition $windowHandle $processId $x $y $true)
        Invoke-VerifiedButtonClick $windowHandle $processId $x $y 0x0002 0x0004 2
    } elseif ($action -eq "right_click") {
        [void](Set-VerifiedPointerPosition $windowHandle $processId $x $y $true)
        Invoke-VerifiedButtonClick $windowHandle $processId $x $y 0x0008 0x0010 1
    } elseif ($action -eq "drag") {
        $null = Assert-PointerTarget $windowHandle $processId $x $y $true
        $null = Assert-PointerTarget $windowHandle $processId $endX $endY $false
        [void](Set-VerifiedPointerPosition $windowHandle $processId $x $y $false)
        [void](Assert-PointerTarget $windowHandle $processId $x $y $false)
        [MarketXNativeInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
        try {
            $deltaX = [double]($endX - $x)
            $deltaY = [double]($endY - $y)
            $distance = [Math]::Sqrt(($deltaX * $deltaX) + ($deltaY * $deltaY))
            $steps = [Math]::Max(1, [int][Math]::Ceiling($distance / 8.0))
            for ($step = 1; $step -le $steps; $step++) {
                $nextX = [int][Math]::Round($x + (($endX - $x) * ($step / [double]$steps)), [MidpointRounding]::AwayFromZero)
                $nextY = [int][Math]::Round($y + (($endY - $y) * ($step / [double]$steps)), [MidpointRounding]::AwayFromZero)
                [void](Set-VerifiedPointerPosition $windowHandle $processId $nextX $nextY $false)
                Start-Sleep -Milliseconds 1
            }
        } finally {
            [MarketXNativeInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
        }
    } elseif ($action -eq "wheel") {
        $delta = [int]$requestArgs.delta
        if ($delta -eq 0 -or [Math]::Abs($delta) -gt 1200) { throw "invalid_wheel_delta" }
        $target = Set-VerifiedPointerPosition $windowHandle $processId $x $y $true
        [void](Assert-PointerTarget $windowHandle $processId $x $y $false)
        $data = [BitConverter]::ToUInt32([BitConverter]::GetBytes($delta), 0)
        [MarketXNativeInput]::mouse_event(0x0800, 0, 0, $data, [UIntPtr]::Zero)
    }
    return [ordered]@{ performed = $true; scope = "marketx_client_area"; action = $action }
}

function Capture-MarketXWindow([int]$windowHandle, [int]$processId) {
    $null = Get-VerifiedWindow $windowHandle $processId
    if (-not [MarketXNativeInput]::IsWindowVisible([IntPtr]$windowHandle) -or
        [MarketXNativeInput]::IsIconic([IntPtr]$windowHandle)) {
        throw "marketx_window_not_visible"
    }
    $bounds = Get-NativeWindowBounds $windowHandle
    $width = [int]$bounds.width
    $height = [int]$bounds.height
    if ($width -le 0 -or $height -le 0 -or $width -gt 6000 -or $height -gt 6000) {
        throw "invalid_window_bounds"
    }
    $bitmap = New-Object System.Drawing.Bitmap($width, $height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $stream = New-Object System.IO.MemoryStream
    $deviceContext = [IntPtr]::Zero
    try {
        $deviceContext = $graphics.GetHdc()
        if (-not [MarketXNativeInput]::PrintWindow([IntPtr]$windowHandle, $deviceContext, 2)) {
            throw "window_capture_failed"
        }
        $graphics.ReleaseHdc($deviceContext)
        $deviceContext = [IntPtr]::Zero
        $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
        return [ordered]@{
            mimeType = "image/png"
            data = [Convert]::ToBase64String($stream.ToArray())
            name = "Market X"
        }
    } finally {
        if ($deviceContext -ne [IntPtr]::Zero) { $graphics.ReleaseHdc($deviceContext) }
        $stream.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

function Invoke-Request($request) {
    $requestArgs = $request.arguments
    Set-SessionIdentity $requestArgs
    switch ([string]$request.operation) {
        "list_marketx_windows" {
            $windows = @(Get-MarketXWindows)
            $projections = @()
            foreach ($window in $windows) {
                $projections += (Get-WindowProjection $window)
            }
            return [ordered]@{ windows = @($projections) }
        }
        "get_marketx_window" {
            $windows = @(Get-MarketXWindows)
            if ($windows.Count -eq 0) { return [ordered]@{ found = $false; name = "Market X" } }
            if ($windows.Count -gt 1) { throw "marketx_window_ambiguous" }
            return (Get-WindowProjection $windows[0])
        }
        "activate_marketx_window" {
            return (Activate-MarketXWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId))
        }
        "get_accessibility_tree" {
            $window = Get-VerifiedWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId)
            $remainingCount = [int]$requestArgs.maxNodes
            $remaining = [ref]$remainingCount
            return (Get-AccessibleTreeNode $window 0 ([int]$requestArgs.maxDepth) $remaining)
        }
        "capture_marketx_window" {
            return (Capture-MarketXWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId))
        }
        "click_element" {
            if ($script:ApprovedClickIds -cnotcontains [string]$requestArgs.automationId) { throw "action_id_not_approved" }
            $window = Get-VerifiedWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId)
            $element = Find-ExactElement $window ([string]$requestArgs.automationId) $null ([string]$requestArgs.role) $true
            Invoke-AccessibleClick $element
            return [ordered]@{ clicked = $true; automationId = [string]$requestArgs.automationId; role = Get-ElementRole $element; name = $element.Current.Name }
        }
        "set_element_value" {
            if ($script:ApprovedValueIds -cnotcontains [string]$requestArgs.automationId) { throw "action_id_not_approved" }
            $window = Get-VerifiedWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId)
            $element = Find-ExactElement $window ([string]$requestArgs.automationId) $null ([string]$requestArgs.role) $true
            Set-AccessibleValue $element ([string]$requestArgs.value)
            return [ordered]@{ set = $true; automationId = [string]$requestArgs.automationId }
        }
        "select_element_option" {
            if ($script:ApprovedSelectIds -cnotcontains [string]$requestArgs.automationId) { throw "action_id_not_approved" }
            $window = Get-VerifiedWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId)
            $combo = Find-ExactElement $window ([string]$requestArgs.automationId) $null "combobox" $true
            return (Select-AccessibleOption $combo ([string]$requestArgs.optionName))
        }
        "wait_for_element" {
            $window = Get-VerifiedWindow ([int]$requestArgs.windowHandle) ([int]$requestArgs.processId)
            $started = [Diagnostics.Stopwatch]::StartNew()
            do {
                try {
                    $element = Find-ExactElement $window ([string]$requestArgs.automationId) ([string]$requestArgs.name) ([string]$requestArgs.role) $false
                    return [ordered]@{ found = $true; role = Get-ElementRole $element; name = $element.Current.Name; automationId = $element.Current.AutomationId }
                } catch {
                    if ($_.Exception.Message -eq "element_ambiguous") { throw }
                    Start-Sleep -Milliseconds 125
                }
            } while ($started.ElapsedMilliseconds -lt [int]$requestArgs.timeoutMs)
            return [ordered]@{ found = $false }
        }
        "pointer_action" {
            return (Invoke-PointerAction $requestArgs)
        }
        default { throw "operation_not_allowed" }
    }
}

try {
    $line = [Console]::In.ReadLine()
    if ([string]::IsNullOrWhiteSpace($line)) { throw "request_required" }
    $request = ConvertFrom-Json -InputObject $line
    $result = Invoke-Request $request
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject $result -Depth 12 -Compress))
} catch {
    $message = $_.Exception.Message
    if ([string]::IsNullOrWhiteSpace($message)) { $message = "windows_uia_error" }
    [Console]::Out.WriteLine((ConvertTo-Json -InputObject ([ordered]@{ error = $message }) -Compress))
    exit 1
}
