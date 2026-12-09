---
name: tradingview-design-spec
description: Complete TradingView design system and visual parity specification (TradingView design specification) synthesized from official tradingview/lightweight-charts defaults, TradingView Advanced Charts CSS theme docs, open-source GitHub theme repositories, and live CDP measurements. Use when building, styling, or auditing charting toolbars, side rails, menus, dialogs, light/dark themes, typography, border radii, series colors, or canvas control points.
---

# TradingView Design System

## MarketX Authority

Use this document as a measurement and parity reference. The current owner-authored
X implementation code is the authority for MarketX. When a value or behavior in
this specification conflicts with the current X code, preserve the code and record
the specification discrepancy for review.


Comprehensive design system and implementation reference for TradingView-style financial charting interfaces, synthesizing official `tradingview/lightweight-charts` source defaults, `--tv-color-*` CSS custom properties, open-source GitHub theme libraries, and live TradingView Web/Desktop measurements.

## When to Use

- Building or styling chart top toolbars, drawing/right rails, dropdown menus, context menus, and settings dialogs.
- Configuring light/dark themes (`:root:not(.theme-dark)` / `.theme-dark:root` or `--tv-color-*` variables).
- Setting `lightweight-charts` layout, grid, crosshair, price/time scale, and series defaults to match TradingView.
- Auditing typography, font sizes, border radii, spacing increments, and canvas drawing-tool control points.

## Core Design Principles

1. **Zero-radius button shells with inset state layers**: Toolbar and rail buttons keep `border-radius: 0` on the outer hit box. Hover, active, and opened states render on a `::before` pseudo-element with `inset: 2px; border-radius: 6px` (top toolbar) or `inset: 3px; border-radius: 8px` (right rail).
2. **4px platform gutters instead of heavy shadows**: Panels sit on a `4px` platform gutter (`#ebebeb` in light mode) with crisp `1px` dividers rather than drop shadows on every container.
3. **Font separation (canvas vs. chrome)**: Official `lightweight-charts` canvas text uses `-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif` (`12px` default); Pine labels always render `Trebuchet MS`. App chrome uses the same stack or system sans (`Segoe UI` on Windows) with tabular numerals (`tabular-nums`) for prices.
4. **Two-tier series palette**: Distinguish between `lightweight-charts` library defaults (`#26a69a` / `#ef5350`, `#2196f3`) and TradingView Web/Desktop v5+ live colors (`#089981` / `#f23645`, `#2962ff`).
5. **Derived drawing-tool colors**: Derive Long/Short TP/SL and zone colors from the active theme's bullish/bearish/accent palette, using `15%-20%` zone fill opacity on dark backgrounds and `10%-15%` on light backgrounds.

## Workflow

1. **Identify the surface and theme**: Determine whether you are styling app chrome (toolbar, rail, popup, dialog) or chart canvas (grid, scales, series, drawings) and check light vs. dark theme selectors.
2. **Pull exact tokens**: Copy the exact dimensions, radii, and hex values from the specification tables below rather than estimating visually.
3. **Preserve hit box vs. visual layer**: Keep outer toolbar buttons flush (`38x38` or `75x38` top, `44x44` right rail) and apply inner radii only to `::before` state layers.
4. **Verify contrast and pointer boundaries**: Ensure overlay HUD rows use `pointer-events-none` on wrappers and `pointer-events-auto` only on interactive buttons so underlying chart/legend controls remain clickable.

---

# TradingView UI Tokens, Typography, Radii & Panel Specs

Synthesized from TradingView Advanced Charts CSS Color Themes, `tradingview/lightweight-charts` (`make-font.ts`, `layout-options-defaults.ts`), DesignMD TradingView tokens, and live CDP measurements.

## 1. Typography & Font Sizes

- **Official Chart / Canvas Font Stack** (`lightweight-charts/src/helpers/make-font.ts`):
  `-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif`
- **Monospace / Price Scale Numerals**:
  `'JetBrains Mono', 'SFMono-Regular', Consolas, ui-monospace, monospace` with `font-variant-numeric: tabular-nums`
- **Font Size Scale**:
  - `11px - 12px` (`400`): Timeframe group headers, chart axis ticks, `lightweight-charts` default `layout.fontSize: 12`
  - `13px` (`400`, `line-height: 18px`): Context menus (`.tv-chart-menu`), compact action rows
  - `14px` (`400`): Top toolbar chips, dropdown items, chart-style menu labels
  - `14px` (`600`): Symbol search capsule label
  - `16px - 20px` (`600`): Modal/dialog headers (e.g. Alerts, Settings)

## 2. Panel Geometry, Spacing & Border Radii

- **Spacing increment**: `1px` base grid; standard UI paddings `4px`, `8px`, `12px`.
- **Platform gutter**: `4px` (`#ebebeb` light).
- **Top Toolbar**:
  - Height: `38px`
  - Divider: `1x22px` (`margin: 0 4px`, `y: 8px`)
  - Icon button: `38x38px`, outer `border-radius: 0`, `::before` `inset: 2px`, `border-radius: 6px` (`34x34` visual box)
  - Text + Icon button (Indicators, Alerts, Replay): `75x38px`, icon `28x28px`; attached dropdown arrow `24x38px` (`8x4px` chevron)
  - Symbol search capsule: `min-width: 128px`, `height: 28px`, `border-radius: 14px`, `padding: 0 34px 0 12px`, trailing icon `18px`
- **Right Tool Rail**:
  - Width: `45px`, `padding: 2px 0`, `gap: 2px`
  - Button: `44x44px`, outer `border-radius: 0`, `::before` `inset: 3px`, `border-radius: 8px`
  - Divider: `33x1px`
- **Menus, Popovers & Dialogs**:
  - Dropdown / Popover container: `border-radius: 8px` (TV style menu `264px` wide or `239px` compact, row height `40px`, icon `28px`, star `18x18px`; timeframe menu `196px` wide, row height `32px`, `rounded-[8px]`)
  - Layout preset menu: `428px` wide, preset buttons `29x27px` (`27x25px` for 4-split), `border-radius: 4px`, `gap: 10px`
  - Settings / Alert dialogs: `border-radius: 8px - 12px`, centered modal `480px` wide (alert composer)
  - Switch toggle (TradingView brand style): `38x20px` track, `border-radius: 20px`, `14x14px` circular thumb (`250ms ease-out`, `translate(3px, 3px)` off / `translate(21px, 3px)` on)
  - Dark hover tooltips: `#303030` / `#646464`, `4px` viewport margin, `4px` trigger offset
- **Chart Scales**:
  - Price axis minimum width: `72px`
  - Time axis minimum height: `28px`

## 3. Light & Dark Color Tokens

### Light Theme (`:root:not(.theme-dark)`)
- **Platform gutter / Symbol capsule / UI divider**: `#ebebeb` (`rgb(235, 235, 235)`)
- **Pane / Raised surface**: `#ffffff`
- **Chart pane separator** (`lightweight-charts`): `#E0E3EB` (hover `rgba(178, 181, 189, 0.2)`)
- **Chart grid**: `#d5d5d5` (TV live light) / `#D6DCDE` (`lightweight-charts` default)
- **Hover surface**: `#f2f2f2` (`rgb(242, 242, 242)`)
- **Active + Hover**: `#dbdbdb`
- **Pressed / Selected chip**: `#e0e3eb`
- **Selected dark pill (menus)**: `#222222` or `#303030` (text `#ffffff`)
- **Primary text**: `#0f0f0f` (`#191919` in `lightweight-charts` default)
- **Muted text**: `#707070` / `#787b86`

### Dark Theme (`.theme-dark:root`)
- **Chart canvas**: `#131722`
- **Panel / Container / Raised surface**: `#1e222d`
- **Hover / Secondary surface**: `#2a2e39` / `#222222`
- **Selected / Active segment**: `#303030` / `#363a45`
- **UI Divider**: `#464646` / `#2a2e39`
- **Primary text**: `#d1d4dc`
- **Muted text**: `#787b86` / `#b8b8b8`

### Semantic Brand & Accents
- **Primary accent / Focus / Selection**: `#2962ff` (`#0000ee` brand link in DesignMD)
- **Switch track off**: `#a3a6af`
- **Switch track on**: `#2962ff`

## 4. Official CSS Custom Properties (`--tv-color-*`)

Source: TradingView Advanced Charts Documentation (`CSS Color Themes`).

- `--tv-color-platform-background`
- `--tv-color-pane-background`
- `--tv-color-toolbar-button-background-hover`
- `--tv-color-toolbar-button-background-expanded`
- `--tv-color-toolbar-button-background-active`
- `--tv-color-toolbar-button-background-active-hover`
- `--tv-color-toolbar-button-text`
- `--tv-color-toolbar-button-text-hover`
- `--tv-color-toolbar-button-text-active`
- `--tv-color-toolbar-button-text-active-hover`
- `--tv-color-item-active-text`
- `--tv-color-toolbar-toggle-button-background-active`
- `--tv-color-toolbar-toggle-button-background-active-hover`
- `--tv-color-toolbar-divider-background`
- `--tv-color-toolbar-save-layout-loader`
- `--tv-color-bar-mark-background-color`
- `--tv-color-popup-background`
- `--tv-color-popup-element-text`
- `--tv-color-popup-element-text-hover`
- `--tv-color-popup-element-background-hover`
- `--tv-color-popup-element-divider-background`
- `--tv-color-popup-element-secondary-text`
- `--tv-color-popup-element-hint-text`
- `--tv-color-popup-element-text-active`
- `--tv-color-popup-element-background-active`


---

# Chart Series, Scales, Crosshair & Drawing Tool Specs

Synthesized from `tradingview/lightweight-charts` source defaults, TradingView Pine Script v6 color constants, `ImranDev3/tradingview-themes`, and live TradingView Web/Desktop measurements.

## 1. Official `lightweight-charts` Defaults vs. TradingView Live v5+

### Candlestick & Bar Series
- **TradingView Live v5+ / Pine v6**:
  - Bullish / Up: `#089981`
  - Bearish / Down: `#f23645`
  - Neutral / Close / Gray: `#787b86`
  - Step / Alternate highlight: `#f23687`
- **`lightweight-charts` Library Defaults** (`src/model/series/candlestick-series.ts`):
  - `upColor`: `#26a69a`, `borderUpColor`: `#26a69a`, `wickUpColor`: `#26a69a`
  - `downColor`: `#ef5350`, `borderDownColor`: `#ef5350`, `wickDownColor`: `#ef5350`
  - Fallback `borderColor`: `#378658`, `wickColor`: `#737375`

### Line, Area & Baseline Series
- **Line** (`line-series.ts` vs. TV live):
  - `lightweight-charts` default: `#2196f3`, `lineWidth: 3`, `crosshairMarkerRadius: 4`, `crosshairMarkerBorderWidth: 2`
  - TradingView Web/Desktop live: `#2962ff`
- **Area** (`area-series.ts`):
  - `lineColor`: `#33D778` (LWC default) / `#2962ff` (TV live)
  - `topColor`: `rgba(46, 220, 135, 0.4)` (LWC) / `rgba(41, 98, 255, 0.28)` (TV blue)
  - `bottomColor`: `rgba(40, 221, 100, 0)`
- **Baseline** (`baseline-series.ts`):
  - `topLineColor`: `rgba(38, 166, 154, 1)` (`#089981` in TV live)
  - `topFillColor1`: `rgba(38, 166, 154, 0.28)` -> `topFillColor2`: `rgba(38, 166, 154, 0.05)` (TV live dynamic baseline anchors to first visible close, `0.135 -> 0.07` gradient)
  - `bottomLineColor`: `rgba(239, 83, 80, 1)` (`#f23645` in TV live)
  - `bottomFillColor1`: `rgba(239, 83, 80, 0.05)` -> `bottomFillColor2`: `rgba(239, 83, 80, 0.28)`

## 2. Crosshair, Grid & Scale Defaults

From `tradingview/lightweight-charts/src/api/options/`:
- **Crosshair** (`crosshair-options-defaults.ts`):
  - `color`: `#9598A1`
  - `width`: `1`, `style`: `LineStyle.LargeDashed`
  - `labelBackgroundColor`: `#131722`
  - `mode`: `CrosshairMode.Magnet`
- **Grid** (`grid-options-defaults.ts`):
  - `vertLines.color` / `horzLines.color`: `#D6DCDE` (LWC default), `#d5d5d5` (TV live light)
- **Price Scale** (`price-scale-options-defaults.ts`):
  - `borderColor`: `#2B2B43` (LWC default)
  - `scaleMargins`: `{ top: 0.2, bottom: 0.1 }`
  - `tickMarkDensity`: `2.5` (TV live targets ~35px label spacing with `1/2/2.5/4/5 x 10^n` steps)
- **Time Scale** (`time-scale-options-defaults.ts`):
  - `barSpacing`: `6`, `minBarSpacing`: `0.5`
  - `borderColor`: `#2B2B43` (LWC default)

## 3. Drawing Tools & Canvas Control Points

### Theme-Derived Tool Colors (`ImranDev3/tradingview-themes` pattern)
- **TP / Bullish tools**: inherit theme `up` / `borderUp` (`#089981`)
- **SL / Bearish tools**: inherit theme `down` / `borderDown` (`#f23645`)
- **Lines, Fib, Order-block accents**: inherit theme `accent` (`#2962ff`)
- **Zone / Rectangle fill opacity**: `15%-20%` on dark themes, `10%-15%` on light themes

### Canvas Control Points (`controlPoints.ts` TV parity)
- **Anchor ring color**: `#1e53e5`
- **Anchor fill**: active chart background (`#ffffff` light / `#131722` dark)
- **Endpoint circle radius**: `6px` (`strokeWidth: 1px` idle, `2px` selected/pressed)
- **Hover halo**: `rgba(30, 83, 229, 0.2)`, radius `7.5px` (`6 + 1.5`), `3px` stroke
- **Line midpoint radius**: `4px` (rounded square handle for vertical line)
- **Position tool handle radius**: `3.5px`
- **Selection axis highlights**: pill color `#2962FF`, band fill `rgba(41, 98, 255, 0.16)`, time pill height `18px`, `border-radius: 3px`


## Gotchas

- Never copy light-theme hover (`#f2f2f2`) or grid (`#d5d5d5` / `#D6DCDE`) into dark mode; always pair with dark tokens (`#2a2e39` / `#222222` hover, `#131722` canvas).
- Do not use `rounded-full` on the `28px` symbol search pill if strict parity expects `rounded-[14px]` with `0 34px 0 12px` padding.
- Note that `lightweight-charts` defaults (`#26a69a` / `#ef5350`, `#D6DCDE` grid, `#2B2B43` scale border) differ slightly from TradingView Web/Desktop live v5+ (`#089981` / `#f23645`, `#d5d5d5` light grid). Pick one target consistently per surface.
