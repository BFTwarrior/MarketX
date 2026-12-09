/**
 * Colour resolution for the in-chart pane header (`ChartPaneHud`).
 *
 * The HUD floats directly on the Lightweight Charts canvas, so its legibility
 * depends on the *chart background* the user configured — not on the terminal
 * theme. A light terminal over a black canvas used to paint `--text-rgb`
 * (15,15,15) on black (1.10:1), which is the "too dark" header from the paired
 * TradingView capture. This module keeps that decision pure and testable.
 */

export interface ChartPaneHudTone {
  /** Symbol title and exchange metadata. */
  ink: string;
  /** OHLC field labels. */
  muted: string;
  /** Up-candle OHLC values and bid/ask accents. */
  bull: string;
  /** Down-candle OHLC values and bid/ask accents. */
  bear: string;
}

/** TV's measured dark-canvas title and field-label greys. */
const DARK_SURFACE_TONE: ChartPaneHudTone = {
  ink: "#d4d4d4",
  muted: "#989898",
  bull: "#26a69a",
  bear: "#ef5350",
};

const LIGHT_SURFACE_TONE: ChartPaneHudTone = {
  ink: "#0f0f0f",
  muted: "#666666",
  bull: "#067a65",
  bear: "#d9365a",
};

type Rgb = readonly [number, number, number];

interface Rgba {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

const HEX_PATTERN = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const RGB_PATTERN =
  /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+)\s*)?\)$/i;

function parseChartColor(color: string): Rgba | null {
  const value = color.trim();
  const hex = HEX_PATTERN.exec(value);
  if (hex) {
    const body = hex[1];
    return {
      red: Number.parseInt(body.slice(0, 2), 16),
      green: Number.parseInt(body.slice(2, 4), 16),
      blue: Number.parseInt(body.slice(4, 6), 16),
      alpha: hex[2] ? Number.parseInt(hex[2], 16) / 255 : 1,
    };
  }
  const rgb = RGB_PATTERN.exec(value);
  if (!rgb) return null;

  const channels = [rgb[1], rgb[2], rgb[3]].map(Number);
  if (channels.some((channel) => !Number.isFinite(channel))) return null;
  const rawAlpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  if (!Number.isFinite(rawAlpha)) return null;
  return {
    red: Math.min(255, channels[0]),
    green: Math.min(255, channels[1]),
    blue: Math.min(255, channels[2]),
    alpha: Math.max(0, Math.min(1, rawAlpha)),
  };
}

/** Parse the RGB channels of a chart colour, ignoring its alpha component. */
export function parseChartBackgroundColor(color: string): Rgb | null {
  const parsed = parseChartColor(color);
  return parsed ? [parsed.red, parsed.green, parsed.blue] : null;
}

/** Composite a configured chart background over the theme's opaque canvas base. */
export function compositeChartBackgroundColor(
  color: string,
  backdrop: string,
): string | null {
  const foreground = parseChartColor(color);
  const background = parseChartColor(backdrop);
  if (!foreground || !background || background.alpha !== 1) return null;

  const channel = (front: number, back: number) =>
    Math.round(front * foreground.alpha + back * (1 - foreground.alpha))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(foreground.red, background.red)}${channel(foreground.green, background.green)}${channel(foreground.blue, background.blue)}`;
}

/**
 * The chart renderer receives an opaque, pre-composited background. Keeping
 * translucent settings out of the canvas makes the HUD and rendered surface
 * use exactly the same colour regardless of the DOM underneath the canvas.
 */
export function resolveOpaqueChartBackground(color: string, backdrop: string): string | null {
  return compositeChartBackgroundColor(color, backdrop);
}

/** WCAG 2.1 relative luminance of a parsed sRGB colour. */
export function relativeLuminance(color: Rgb): number {
  const channel = (raw: number) => {
    const value = raw / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color[0]) + 0.7152 * channel(color[1]) + 0.0722 * channel(color[2]);
}

/** WCAG 2.1 contrast ratio between two CSS colours; 1 when either is unparseable. */
export function contrastRatio(foreground: string, background: string): number {
  const fore = parseChartBackgroundColor(foreground);
  const back = parseChartBackgroundColor(background);
  if (!fore || !back) return 1;
  const a = relativeLuminance(fore);
  const b = relativeLuminance(back);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Pick the HUD palette that reads best on the resolved canvas colour.
 *
 * Rather than thresholding on luminance, both candidate surfaces are scored by
 * the contrast of their *ink* against the canvas and the higher one wins; ties
 * fall back to the light surface. That keeps the choice correct for mid-grey
 * canvases too, where neither pure-black nor pure-white ink clears 4.5:1.
 */
export function resolveChartPaneHudTone(background: string): ChartPaneHudTone {
  if (!parseChartBackgroundColor(background)) return LIGHT_SURFACE_TONE;
  const darkContrast = contrastRatio(DARK_SURFACE_TONE.ink, background);
  const lightContrast = contrastRatio(LIGHT_SURFACE_TONE.ink, background);
  return darkContrast > lightContrast ? DARK_SURFACE_TONE : LIGHT_SURFACE_TONE;
}
