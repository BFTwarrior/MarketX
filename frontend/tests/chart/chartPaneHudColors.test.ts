import test from "node:test";
import assert from "node:assert/strict";
import {
  compositeChartBackgroundColor,
  contrastRatio,
  resolveChartPaneHudTone,
} from "../../src/components/chart/chartPaneHudColors";
import {
  buildChartSettingsOptions,
  resolveChartBackgroundColor,
} from "../../src/components/chart/settings/chartSettingsOptions";
import {
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettings,
  type ChartSettings,
} from "../../src/store/chartSettingsModel";

function withBackground(
  color: string,
  backgroundStyle: ChartSettings["appearance"]["backgroundStyle"] =
    DEFAULT_CHART_SETTINGS.appearance.backgroundStyle,
): ChartSettings {
  return sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    appearance: {
      ...DEFAULT_CHART_SETTINGS.appearance,
      backgroundColor: color,
      backgroundStyle,
    },
  });
}

// The reported regression: a light terminal kept a black chart background, so
// the HUD inherited --text-rgb (15 15 15) and printed 1.10:1 ink on the canvas.
// TradingView's paired capture of the same BTCUSDT chart prints its legend in
// neutral greys around 7:1 on black (measured: glyph core #989898 / #d4d4d4).
test("black chart background selects TradingView-like HUD greys", () => {
  const tone = resolveChartPaneHudTone("#000000");
  assert.equal(tone.ink, "#d4d4d4");
  assert.equal(tone.muted, "#989898");
  assert.equal(tone.bull, "#26a69a");
  assert.equal(tone.bear, "#ef5350");
  assert.ok(contrastRatio(tone.ink, "#000000") >= 14);
  assert.ok(contrastRatio(tone.muted, "#000000") >= 7);
  // Guard the exact defect: light-theme ink is unreadable on the same canvas.
  assert.ok(contrastRatio("#0f0f0f", "#000000") < 1.2);
});

test("white chart background keeps the light-surface HUD ink", () => {
  const tone = resolveChartPaneHudTone("#ffffff");
  assert.equal(tone.ink, "#0f0f0f");
  assert.equal(tone.muted, "#666666");
  assert.equal(tone.bull, "#067a65");
  assert.equal(tone.bear, "#d9365a");
  assert.ok(contrastRatio(tone.ink, "#ffffff") >= 4.5);
  assert.ok(contrastRatio(tone.muted, "#ffffff") >= 4.5);
  assert.ok(contrastRatio(tone.ink, "#ffffff") > contrastRatio(tone.muted, "#ffffff"));
  assert.ok(contrastRatio(tone.bull, "#ffffff") >= 4.5, "up OHLC value must stay readable");
  assert.ok(contrastRatio(tone.bear, "#ffffff") >= 4.5, "down OHLC value must stay readable");
});

test("the product's default dark chart canvas selects the dark-surface ink", () => {
  const tone = resolveChartPaneHudTone("#0b1220");
  assert.equal(tone.ink, "#d4d4d4");
  assert.ok(contrastRatio(tone.ink, "#0b1220") >= 7);
});

test("user-chosen backgrounds are judged by luminance, not by the app theme", () => {
  for (const background of ["#000000", "#0b1220", "#131313", "#1e222d", "#0d1b2a", "#1a3a2a"]) {
    assert.equal(resolveChartPaneHudTone(background).ink, "#d4d4d4", background);
  }
  for (const background of ["#ffffff", "#fafafa", "#d4d4d4", "#e5e7eb"]) {
    assert.equal(resolveChartPaneHudTone(background).ink, "#0f0f0f", background);
  }
});

test("every resolvable background gets the higher-contrast ink of the two surfaces", () => {
  const backgrounds = [
    "#000000", "#0b1220", "#131313", "#1e222d", "#2b2b2b", "#4a4a4a", "#808080",
    "#a0a0a0", "#b8b8b8", "#d0d0d0", "#ffffff", "#d4d4d4", "#0d1b2a", "#1a3a2a",
  ];
  for (const background of backgrounds) {
    const tone = resolveChartPaneHudTone(background);
    const chosen = contrastRatio(tone.ink, background);
    const other = contrastRatio(tone.ink === "#d4d4d4" ? "#0f0f0f" : "#d4d4d4", background);
    assert.ok(chosen >= other, `${background}: ${chosen} < ${other}`);
  }
});

test("RGB chart colours parse and alpha is composited against the surface", () => {
  assert.equal(compositeChartBackgroundColor("rgb(0, 0, 0)", "#ffffff"), "#000000");
  assert.equal(compositeChartBackgroundColor("rgba(0, 0, 0, 0.6)", "#ffffff"), "#666666");
  assert.equal(compositeChartBackgroundColor("rgba(0, 0, 0, .5)", "#ffffff"), "#808080");
  assert.equal(compositeChartBackgroundColor("#ffffff00", "#000000"), "#000000");
  assert.equal(compositeChartBackgroundColor("#00000080", "#ffffff"), "#7f7f7f");
  assert.equal(resolveChartPaneHudTone("rgb(255, 255, 255)").ink, "#0f0f0f");
});

test("transparent backgrounds are resolved before chart painting and HUD selection", () => {
  const transparentBlackOnLight = resolveChartBackgroundColor(
    withBackground("rgba(0, 0, 0, 0)"),
    "light",
  );
  assert.equal(transparentBlackOnLight, "#ffffff");
  assert.equal(resolveChartPaneHudTone(transparentBlackOnLight).ink, "#0f0f0f");

  const transparentWhiteOnDark = resolveChartBackgroundColor(
    withBackground("#ffffff00"),
    "dark",
  );
  assert.equal(transparentWhiteOnDark, "#000000");
  assert.equal(resolveChartPaneHudTone(transparentWhiteOnDark).ink, "#d4d4d4");

  const halfBlackOnLight = resolveChartBackgroundColor(
    withBackground("rgba(0, 0, 0, 0.5)"),
    "light",
  );
  assert.equal(halfBlackOnLight, "#808080");
  assert.equal(resolveChartPaneHudTone(halfBlackOnLight).ink, "#0f0f0f");

  const halfWhiteOnDark = resolveChartBackgroundColor(
    withBackground("rgba(255, 255, 255, 0.5)"),
    "dark",
  );
  assert.equal(halfWhiteOnDark, "#808080");
  assert.equal(resolveChartPaneHudTone(halfWhiteOnDark).ink, "#0f0f0f");
});

test("chart painting and HUD use the same opaque alpha-composited background", () => {
  const cases = [
    { color: "rgba(0, 0, 0, 0)", theme: "light" as const, expected: "#ffffff", ink: "#0f0f0f" },
    { color: "#ffffff00", theme: "dark" as const, expected: "#000000", ink: "#d4d4d4" },
    { color: "rgba(0, 0, 0, 0.5)", theme: "light" as const, expected: "#808080", ink: "#0f0f0f" },
    { color: "rgba(255, 255, 255, 0.5)", theme: "dark" as const, expected: "#808080", ink: "#0f0f0f" },
    { color: "#000000ff", theme: "light" as const, expected: "#000000", ink: "#d4d4d4" },
    { color: "rgba(255, 255, 255, 1)", theme: "dark" as const, expected: "#ffffff", ink: "#0f0f0f" },
  ];

  for (const { color, theme, expected, ink } of cases) {
    const resolvedBackground = resolveChartBackgroundColor(withBackground(color), theme);
    assert.equal(resolvedBackground, expected, `${theme} ${color} HUD background`);
    assert.equal(resolveChartPaneHudTone(resolvedBackground).ink, ink, `${theme} ${color} HUD ink`);

    for (const backgroundStyle of ["solid", "gradient"] as const) {
      const settings = withBackground(color, backgroundStyle);
      const chartBackground = buildChartSettingsOptions(settings, theme).chart.layout
        ?.background as { color?: string; color2?: string } | undefined;
      assert.equal(chartBackground?.color, expected, `${theme} ${color} ${backgroundStyle} start`);
      if (backgroundStyle === "gradient") {
        assert.equal(chartBackground?.color2, expected, `${theme} ${color} gradient end`);
      } else {
        assert.equal(chartBackground?.color2, undefined, `${theme} ${color} solid has no end colour`);
      }
    }
  }
});

test("settings sanitizer rejects unsupported and malformed chart colours", () => {
  const oversizedChannel = "9".repeat(400);
  const invalidColors = [
    "rgb(100% 0% 0%)",
    "rgb(0 0 0 / 50%)",
    "#abc",
    "#ffffff0g",
    "#ffffff0",
    "rgba(1, 2, 3, .)",
    "rgba(1, 2, 3, 1..0)",
    "rgba(1, 2, 3, 1.1)",
    `rgb(${oversizedChannel}, 0, 0)`,
  ];

  for (const color of invalidColors) {
    const settings = withBackground(color);
    assert.equal(
      settings.appearance.backgroundColor,
      DEFAULT_CHART_SETTINGS.appearance.backgroundColor,
      color,
    );
    assert.equal(resolveChartBackgroundColor(settings, "dark"), "#000000", color);
    const paintedBackground = buildChartSettingsOptions(settings, "dark").chart.layout
      ?.background as { color?: string } | undefined;
    assert.equal(paintedBackground?.color, "#000000", color);
  }
});

test("an unparseable colour falls back to the historical light-surface ink", () => {
  const tone = resolveChartPaneHudTone("not-a-colour");
  assert.equal(tone.ink, "#0f0f0f");
});

test("the chart canvas background resolves independently of the app theme", () => {
  // Default #0b1220 means "use the theme default", so the light terminal paints white.
  assert.equal(resolveChartBackgroundColor(DEFAULT_CHART_SETTINGS, "light"), "#ffffff");
  assert.equal(resolveChartBackgroundColor(DEFAULT_CHART_SETTINGS, "dark"), "#000000");
  // An explicit custom colour — the reported screenshot's black canvas — is kept.
  assert.equal(resolveChartBackgroundColor(withBackground("#000000"), "light"), "#000000");
  assert.equal(resolveChartBackgroundColor(withBackground("#0d1b2a"), "light"), "#0d1b2a");
});

test("light terminal + black custom canvas is the reported combination and now reads", () => {
  const background = resolveChartBackgroundColor(withBackground("#000000"), "light");
  const tone = resolveChartPaneHudTone(background);
  assert.equal(background, "#000000");
  assert.equal(tone.ink, "#d4d4d4");
  assert.ok(contrastRatio(tone.ink, background) >= 7);
});
