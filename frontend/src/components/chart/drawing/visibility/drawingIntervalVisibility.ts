import {
  TF_SECONDS,
  TIMEFRAMES,
  parseTimeframe,
  type Drawing,
  type DrawingIntervalRange,
  type DrawingIntervalVisibility,
  type Timeframe,
} from "../../../../types";

export type DrawingIntervalVisibilityPreset =
  | "all"
  | "current"
  | "current-and-above"
  | "current-and-below";

export const DRAWING_INTERVAL_VISIBILITY_PRESETS: readonly {
  id: DrawingIntervalVisibilityPreset;
  label: string;
}[] = [
  { id: "all", label: "All intervals" },
  { id: "current", label: "Current interval" },
  { id: "current-and-above", label: "Current and above" },
  { id: "current-and-below", label: "Current and below" },
];

/** Bands shown in the visibility tab, in display order, with TradingView's limits. */
export const DRAWING_VISIBILITY_BANDS: readonly {
  unit: DrawingIntervalRange["unit"];
  label: string;
  from: number;
  to: number;
}[] = [
  { unit: "s", label: "SECONDS", from: 1, to: 59 },
  { unit: "m", label: "MINUTES", from: 1, to: 59 },
  { unit: "H", label: "HOURS", from: 1, to: 24 },
  { unit: "D", label: "DAYS", from: 1, to: 366 },
  { unit: "W", label: "WEEKS", from: 1, to: 52 },
  { unit: "M", label: "MONTHS", from: 1, to: 12 },
];

/** Fresh drawings start visible on every TradingView duration category. */
export function defaultDrawingVisibilityRanges(): DrawingIntervalRange[] {
  return DRAWING_VISIBILITY_BANDS.map((band) => ({
    unit: band.unit,
    from: band.from,
    to: band.to,
    enabled: true,
  }));
}

const BAND_BY_UNIT = new Map(
  DRAWING_VISIBILITY_BANDS.map((band) => [band.unit, band] as const),
);

/** Accept any well-formed width, not just the catalog, so "7m" survives a round trip. */
function isAnyTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && parseTimeframe(value) !== null;
}

/** Clamp a persisted band back into the limits the editor offers. */
function normalizeRange(value: unknown): DrawingIntervalRange | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Partial<DrawingIntervalRange>;
  const band = BAND_BY_UNIT.get(raw.unit as DrawingIntervalRange["unit"]);
  if (!band) return undefined;
  const clamp = (input: unknown, fallback: number) => {
    const numeric = Number(input);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(band.to, Math.max(band.from, Math.round(numeric)));
  };
  const from = clamp(raw.from, band.from);
  const to = clamp(raw.to, band.to);
  return {
    unit: band.unit,
    // A reversed span is meaningless; normalise it rather than dropping the band.
    from: Math.min(from, to),
    to: Math.max(from, to),
    enabled: raw.enabled !== false,
  };
}

export function normalizeDrawingIntervalVisibility(
  value: unknown,
): DrawingIntervalVisibility | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const raw = value as {
    timeframes?: unknown;
    ranges?: unknown;
    showOnTicks?: unknown;
    showOnRange?: unknown;
  };
  const hasRanges = Array.isArray(raw.ranges);
  const hasTimeframes = Array.isArray(raw.timeframes);
  const hasCategoryVisibility =
    typeof raw.showOnTicks === "boolean" || typeof raw.showOnRange === "boolean";
  if (!hasRanges && !hasTimeframes && !hasCategoryVisibility) return undefined;

  const selected = hasTimeframes
    ? new Set((raw.timeframes as unknown[]).filter(isAnyTimeframe))
    : new Set<Timeframe>();
  const ordered = [
    ...TIMEFRAMES.filter((timeframe) => selected.has(timeframe)),
    ...[...selected].filter((timeframe) => !(TIMEFRAMES as readonly string[]).includes(timeframe)),
  ];

  const ranges = hasRanges
    ? (raw.ranges as unknown[])
        .map(normalizeRange)
        .filter((band): band is DrawingIntervalRange => band !== undefined)
    : undefined;

  return {
    timeframes: ordered,
    ...(ranges && ranges.length > 0 ? { ranges } : {}),
    ...(typeof raw.showOnTicks === "boolean" ? { showOnTicks: raw.showOnTicks } : {}),
    ...(typeof raw.showOnRange === "boolean" ? { showOnRange: raw.showOnRange } : {}),
  };
}

export function isDrawingVisibleAtTimeframe(
  drawing: Pick<Drawing, "visible" | "intervalVisibility">,
  timeframe: Timeframe,
  chartStyle?: string,
): boolean {
  if (drawing.visible === false) return false;
  const visibility = normalizeDrawingIntervalVisibility(drawing.intervalVisibility);
  if (visibility === undefined) return true;

  const parsedTimeframe = parseTimeframe(timeframe);
  // TV treats ticks and range charts as independent visibility categories,
  // outside the duration bands and explicit bar-interval list.
  if (parsedTimeframe?.unit === "t") return visibility.showOnTicks !== false;
  if (chartStyle === "range") return visibility.showOnRange !== false;

  // Bands win when present: they can match widths the catalog never listed.
  if (visibility.ranges && visibility.ranges.length > 0) {
    const parsed = parsedTimeframe;
    if (!parsed || parsed.seconds === null) return false;
    const band = visibility.ranges.find((entry) => entry.unit === parsed.unit);
    if (!band || !band.enabled) return false;
    return parsed.value >= band.from && parsed.value <= band.to;
  }

  return visibility.timeframes.includes(timeframe);
}

/**
 * Turn a preset into explicit timeframes.
 *
 * Presets are deliberately coarse: they replace the per-unit bands with a
 * plain interval list instead of approximating a band configuration. A preset
 * click therefore resets band customisation — that only happens from the
 * explicit "Intervals: …" actions, never while editing bands, because band
 * edits go through {@link updateVisibilityRange}.
 */
export function intervalVisibilityForPreset(
  preset: DrawingIntervalVisibilityPreset,
  current: Timeframe,
): DrawingIntervalVisibility | undefined {
  if (preset === "all") return undefined;
  const currentSeconds = TF_SECONDS[current];
  const timeframes = TIMEFRAMES.filter((timeframe) => {
    if (preset === "current") return timeframe === current;
    if (preset === "current-and-above") return TF_SECONDS[timeframe] >= currentSeconds;
    return TF_SECONDS[timeframe] <= currentSeconds;
  });
  return { timeframes };
}

/**
 * Build the six duration bands from an explicit interval list.
 *
 * A partial legacy list is migrated to its exact span (5m + 15m becomes a
 * minutes band of 5..15), not to the editor's full band limits. The previous
 * behaviour opened all of minutes 1..59, so the first edit of any band silently
 * revealed the drawing on every custom minute width the user never selected.
 * A list that already covers the whole catalog keeps full bands because that is
 * the same meaning as an untitled drawing's "all intervals".
 *
 * Tick bars have no width band (`DRAWING_VISIBILITY_BANDS` only covers the six
 * duration units), so a legacy list that only contains ticks produces six
 * disabled bands. Used for drawings that predate `ranges`, and as the fallback
 * inside {@link updateVisibilityRange}.
 */
export function rangesFromTimeframes(
  timeframes: readonly Timeframe[],
): DrawingIntervalRange[] {
  const values = new Set(timeframes);
  const coversCatalog = TIMEFRAMES.every((timeframe) => values.has(timeframe));
  return DRAWING_VISIBILITY_BANDS.map((band) => {
    const matching = [...values]
      .map((timeframe) => parseTimeframe(timeframe))
      .filter((parsed) => parsed !== null && parsed.unit === band.unit)
      .map((parsed) => parsed!.value);
    const enabled = matching.length > 0;
    return {
      unit: band.unit,
      from: enabled && !coversCatalog ? Math.min(...matching) : band.from,
      to: enabled && !coversCatalog ? Math.max(...matching) : band.to,
      enabled,
    };
  });
}

/**
 * Update one band, returning the full band list that was passed in.
 *
 * Callers that render the editor pass all six bands, so the result is the
 * complete set; a partial legacy `ranges` array stays partial on purpose —
 * a missing band means "no interval of that unit is visible".
 */
export function updateVisibilityRange(
  visibility: DrawingIntervalVisibility | undefined,
  unit: DrawingIntervalRange["unit"],
  patch: Partial<Omit<DrawingIntervalRange, "unit">>,
): DrawingIntervalVisibility {
  const existing = visibility?.ranges ?? (visibility
    ? rangesFromTimeframes(visibility.timeframes)
    : defaultDrawingVisibilityRanges());
  const band = BAND_BY_UNIT.get(unit);
  const next = existing.map((entry) => {
    if (entry.unit !== unit) return entry;
    const from = Math.min(band!.to, Math.max(band!.from, Math.round(patch.from ?? entry.from)));
    const to = Math.min(band!.to, Math.max(band!.from, Math.round(patch.to ?? entry.to)));
    return {
      unit,
      from: Math.min(from, to),
      to: Math.max(from, to),
      enabled: patch.enabled ?? entry.enabled,
    };
  });
  // Mirror the bands back into the legacy list so older readers and the
  // preset matcher keep seeing a sensible value.
  const timeframes = TIMEFRAMES.filter((timeframe) => {
    const parsed = parseTimeframe(timeframe);
    if (!parsed) return false;
    const match = next.find((entry) => entry.unit === parsed.unit);
    return Boolean(match?.enabled) && parsed.value >= match!.from && parsed.value <= match!.to;
  });
  return {
    timeframes,
    ranges: next,
    ...(visibility?.showOnTicks !== undefined ? { showOnTicks: visibility.showOnTicks } : {}),
    ...(visibility?.showOnRange !== undefined ? { showOnRange: visibility.showOnRange } : {}),
  };
}

/** Persist the checkbox-only TradingView categories without disturbing interval bands. */
export function updateDrawingIntervalCategory(
  visibility: DrawingIntervalVisibility | undefined,
  category: "ticks" | "range",
  enabled: boolean,
): DrawingIntervalVisibility | undefined {
  const normalized = normalizeDrawingIntervalVisibility(visibility);
  // No explicit visibility configuration means every chart category is visible.
  if (normalized === undefined && enabled) return undefined;
  const base = normalized ?? {
    timeframes: [...TIMEFRAMES],
    ranges: defaultDrawingVisibilityRanges(),
  };
  return category === "ticks"
    ? { ...base, showOnTicks: enabled }
    : { ...base, showOnRange: enabled };
}

/**
 * Legacy per-interval toggle.
 *
 * The visibility editor now edits bands through {@link updateVisibilityRange};
 * this helper only keeps the mirrored interval list in sync. When the value
 * already carries bands they must survive the round trip, otherwise one
 * checkbox click would silently discard the user's ranges.
 */
export function toggleDrawingInterval(
  visibility: DrawingIntervalVisibility | undefined,
  timeframe: Timeframe,
): DrawingIntervalVisibility | undefined {
  const selected = new Set(visibility?.timeframes ?? TIMEFRAMES);
  if (selected.has(timeframe)) selected.delete(timeframe);
  else selected.add(timeframe);
  const timeframes = TIMEFRAMES.filter((item) => selected.has(item));
  if (visibility?.ranges && visibility.ranges.length > 0) {
    return {
      timeframes,
      ranges: visibility.ranges,
      ...(visibility.showOnTicks !== undefined ? { showOnTicks: visibility.showOnTicks } : {}),
      ...(visibility.showOnRange !== undefined ? { showOnRange: visibility.showOnRange } : {}),
    };
  }
  if (selected.size === TIMEFRAMES.length) return undefined;
  return { timeframes };
}

export function matchesDrawingIntervalPreset(
  visibility: DrawingIntervalVisibility | undefined,
  preset: DrawingIntervalVisibilityPreset,
  current: Timeframe,
): boolean {
  const normalized = normalizeDrawingIntervalVisibility(visibility);
  // Bands are authoritative and cannot be expressed by a coarse preset, so a
  // band-backed drawing never highlights a preset — even when its mirrored
  // interval list happens to match one.
  if (normalized?.ranges && normalized.ranges.length > 0) return false;
  const expected = intervalVisibilityForPreset(preset, current);
  return JSON.stringify(normalized?.timeframes) === JSON.stringify(expected?.timeframes);
}
