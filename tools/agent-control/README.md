# Market X Agent Control

This package is a removable, development-only stdio MCP tool. It is not part of
the Rust/Tauri backend, product runtime, installer, sidecar, or application
network surface.

## WSL setup and commands

Run the package from the WSL checkout with Node.js 24 or newer:

    cd /opt/marketx-work/MarketX/tools/agent-control
    npm ci
    npm test
    npm run smoke:windows
    npm start

A Windows-hosted MCP client can launch the stdio server with:

    wsl.exe --exec node /opt/marketx-work/MarketX/tools/agent-control/src/server.js

npm start runs only the MCP server on stdio. The start_marketx_dev tool
starts the repository's fixed Vite script and opens the fixed installed Edge
executable in app mode. The frontend is served only at
http://127.0.0.1:1420/; Vite uses its strict port configuration. Edge receives
a per-run lowercase 32-hex session token in the fixed URL query parameter
marketxAgentSession and a separate profile directory below
%LOCALAPPDATA%\\MarketX\\AgentControl\\profiles\\<token>. The visible app
window title remains Market X.

The Node package accepts no command, executable, URL, profile path, or process
arguments from MCP callers. WSL starts only npm run dev through
scripts/marketx-dev.sh. The PowerShell Edge launcher accepts only its three
fixed internal operations and validates the generated session token. Stop
terminates only the Edge processes in that token's isolated profile and the
Vite process group recorded by the fixed launcher.

## Window authorization

Before authorizing a window, the MCP process checks that the fixed Vite
launcher is still running and that the fixed Edge launcher reports the same
main Edge process ID, executable path, isolated per-token profile, and exact
app URL containing the private session token. The Edge launcher also enumerates
the process IDs descended from that unique app-mode browser process within the
same profile. Windows whose UIA PID is a renderer can therefore be considered
only when their PID belongs to that verified profile process set.

The UI Automation bridge requires exactly one top-level window titled Market X
whose PID belongs to that verified process set. It rechecks the title, unique
window handle, PID, and profile process set before every UIA operation. A
same-title window from another process or an ambiguous set of matching windows
fails closed.

After authorization, the fixed helper restores and foregrounds only the
managed Edge app window. The MCP response exposes only the normalized title,
native window handle, process ID, outer window bounds, and client bounds
(origin 0,0 plus current width and height). It never returns the session token
or profile path.
get_marketx_window returns found=false until the Vite process, Edge command
line identity, profile process set, title, and unique window checks succeed.
A failed startup is cleaned up through the fixed launcher.

The current Windows UIA tree did not expose the generated DOM root id. The
authorization contract therefore uses the stronger launcher-owned Edge PID,
executable, isolated profile, exact app URL/token, and unique title/PID window
checks rather than relying on that DOM id.

## Exact approved UI IDs

Click targets:

- marketx.agent.symbol-search-button
- marketx.agent.symbol-search-input
- marketx.agent.profile-menu-button
- marketx.agent.theme-toggle

The profile-menu button is the approved opener for the theme toggle.

Value target:

- marketx.agent.symbol-search-input

There are currently no approved combo-box IDs, so select_element_option rejects
every control until a specific safe combo is explicitly added to the allowlist.
Unknown IDs are rejected even when they use the marketx.agent.* prefix.

Pointer coordinates are integer offsets from the verified Market X client
origin (0,0). The MCP schema accepts coordinates from 0 through 20,000; the
Windows adapter then checks them against the current native client bounds before
input. For each target point, it revalidates the launcher-owned window and
foreground state, converts client coordinates with ClientToScreen, and requires
WindowFromPoint plus GetAncestor(GA_ROOT) to resolve to the authorized HWND.
Drags repeat these checks at points no more than 8 pixels apart and always
release the left button in a finally block. An overlay, wrong foreground window,
or out-of-bounds point fails closed.

The exact pointer actions are move, left click (click), left double-click
(double_click), right click (right_click), left-button drag (drag), and wheel
(wheel). Wheel delta is limited to ±1,200 per action and cannot be zero.

## Tool boundary

The MCP server exposes exactly 10 tools:

- start_marketx_dev
- stop_marketx_dev
- get_marketx_window
- get_accessibility_tree
- capture_marketx_window
- click_element
- set_element_value
- select_element_option
- wait_for_element
- pointer_action

It exposes no arbitrary process launch, command strings, JavaScript, Tauri
invoke, filesystem tools, dedicated trading API, or order-entry API.

The accessibility tree is bounded and omits control values. Window capture uses
Win32 PrintWindow against the verified Market X HWND, rejects hidden or
minimized windows, and returns an in-memory PNG. It does not copy screen pixels
or write an image to disk.

## Verification limits

npm test uses mock adapters and never launches Edge or Vite. All 8 tests
passed. They cover the 10-tool MCP surface, profile-process and unique-window
authorization, exact approved IDs, unknown prefixed IDs, supported pointer
actions, client-area bounds, and wheel limits.

npm run smoke:windows requires a launcher-managed Edge session. It checks the
verified window, current client bounds, a PrintWindow capture, and rejection of
an out-of-bounds coordinate before any pointer event. When no managed Edge
session exists, it returns found: false.

Live verification was limited to authorized-window/UIA reads, client-area
coordinate checks, a window-only PrintWindow capture, and one no-button pointer
move that passed the HWND hit-test. No click, drag, or right-click smoke was
performed. An exact profile-menu click request returned element_not_found
because Chromium did not expose the approved Market X control IDs.
