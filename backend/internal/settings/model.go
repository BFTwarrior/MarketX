package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
)

var (
	ErrBadPatch = errors.New("settings: bad patch")
	emptyJSON   = json.RawMessage(`{}`)

	defaultUIJSON    = json.RawMessage(`{"theme":"dark","panels":{"right":320,"bottom":240,"left":52},"bottomTab":"replay","rightOpen":true,"rightPanelTab":"watchlist","bottomOpen":false,"fullscreen":false,"alertCenterOpen":false,"gridVisible":true}`)
	defaultSMCJSON   = json.RawMessage(`{"structure":false,"fvg":false,"orderBlocks":false,"liquidity":false,"displacement":false,"sessions":false,"killzones":false,"swings":false}`)
	defaultChartJSON = json.RawMessage(`{"symbol":"EURUSD","timeZone":"exchange","drawingSyncMode":"chart-only","drawingSyncModeVersion":2,"drawingToolPreferences":{"version":1,"keepDrawing":false,"magnetEnabled":false,"magnetMode":"weak","toolDefaults":{"emoji":{"text":"😊","fontSize":32}},"emojiSelection":{"kind":"emoji","value":"😊"},"emojiRecents":[]}}`)
)

const (
	chartFavoriteTimeframesKey = "favoriteTimeframes"
	chartFavoriteStylesKey     = "favoriteChartStyles"
)

// chartStyleIds is the closed set of chart-style ids the toolbar can render a
// star next to. It mirrors CHART_STYLE_MENU_GROUPS in
// frontend/src/components/toolbar/chartStyleCatalog.ts: the styles API must not
// persist an id the menu cannot show, so this is an allow-list (unlike
// timeframes, where any well-formed width is legal).
//
// Keep in sync with the frontend catalogue — the unit tests in model_test.go
// assert the count and the exact ids so a one-sided edit fails the build.
var chartStyleIds = map[string]int{
	"bars":                  0,
	"candles":               1,
	"hollowCandles":         2,
	"volumeCandles":         3,
	"line":                  4,
	"lineWithMarkers":       5,
	"stepLine":              6,
	"area":                  7,
	"hlcArea":               8,
	"baseline":              9,
	"columns":               10,
	"highLow":               11,
	"volumeFootprint":       12,
	"timePriceOpportunity":  13,
	"sessionVolumeProfile":  14,
	"heikinAshi":            15,
	"renko":                 16,
	"lineBreak":             17,
	"kagi":                  18,
	"pointAndFigure":        19,
	"range":                 20,
}

var defaultFavoriteTimeframes = []string{"1m", "5m", "15m"}

// favoriteTimeframeOrder defines the catalog intervals and the order they keep
// ahead of custom widths in the toolbar. It is deliberately not the validation
// allow-list: any well-formed positive width is a legal favourite, and this map
// only decides ranking. "2m" and "10m" are not listed because TradingView
// Desktop 3.4.1 does not ship them in the default interval menu; a user can
// still favourite either as a custom width and it will sort after the catalog.
var favoriteTimeframeOrder = map[string]int{
	"1m":  0,
	"3m":  1,
	"5m":  2,
	"15m": 3,
	"30m": 4,
	"45m": 5,
	"1H":  6,
	"2H":  7,
	"3H":  8,
	"4H":  9,
	"1D":  10,
	"1W":  11,
	"1M":  12,
}

// favoriteTimeframePattern mirrors the frontend timeframe grammar: a positive
// whole width without leading zeros followed by one of the supported unit
// letters (`s`, `m`, `H`, `D`, `W`, `M`, `t`). A fixed catalog allow-list used
// to reject custom widths such as "7m" with HTTP 400 even though the chart can
// aggregate them from 1-minute bars.
var favoriteTimeframePattern = regexp.MustCompile(`^([1-9][0-9]*)([smHDWMt])$`)

// maxSafeTimeframeWidth is JavaScript's largest exactly representable integer.
// The frontend parser rejects wider values, so the backend must reject them as
// well instead of persisting a favourite the client can never normalize.
const maxSafeTimeframeWidth = 1<<53 - 1

func isFavoriteTimeframe(value string) bool {
	if _, catalogued := favoriteTimeframeOrder[value]; catalogued {
		return true
	}
	match := favoriteTimeframePattern.FindStringSubmatch(value)
	if match == nil {
		return false
	}
	width, err := strconv.ParseUint(match[1], 10, 64)
	return err == nil && width <= maxSafeTimeframeWidth
}

// Document is the complete persisted settings payload returned by the settings API.
type Document struct {
	UI            json.RawMessage `json:"ui"`
	SMC           json.RawMessage `json:"smc"`
	Chart         json.RawMessage `json:"chart"`
	Notifications json.RawMessage `json:"notifications"`
}

// Patch is a partial settings update. Nil means "section not touched".
type Patch struct {
	UI            *json.RawMessage
	SMC           *json.RawMessage
	Chart         *json.RawMessage
	Notifications *json.RawMessage
}

// FavoriteChartStyles is the chart toolbar's ordered set of starred chart
// styles. It lives in the same chart settings document as the timeframe
// favourites, so both star columns share one owner and one cross-device sync
// path — the two menus are meant to behave identically.
type FavoriteChartStyles struct {
	Styles []string `json:"styles"`
}

type FavoriteChartStylesWrite struct {
	Styles []string `json:"styles"`
}

// DefaultFavoriteChartStyles is empty: TradingView ships no pre-starred style,
// and the interval default (1m/5m/15m) has no style equivalent.
var defaultFavoriteChartStyles = []string{}

func FavoriteChartStylesFromDocument(doc Document) FavoriteChartStyles {
	var chart map[string]json.RawMessage
	if err := json.Unmarshal(normalizeSection(doc.Chart), &chart); err != nil {
		return FavoriteChartStyles{Styles: cloneStrings(defaultFavoriteChartStyles)}
	}

	raw, ok := chart[chartFavoriteStylesKey]
	if !ok {
		return FavoriteChartStyles{Styles: cloneStrings(defaultFavoriteChartStyles)}
	}

	var values []string
	if err := json.Unmarshal(raw, &values); err != nil || values == nil {
		return FavoriteChartStyles{Styles: cloneStrings(defaultFavoriteChartStyles)}
	}

	normalized, err := normalizeFavoriteChartStyles(values)
	if err != nil {
		return FavoriteChartStyles{Styles: cloneStrings(defaultFavoriteChartStyles)}
	}
	return FavoriteChartStyles{Styles: normalized}
}

// FavoriteChartStylesPatch validates and serializes an update without
// replacing unrelated chart settings, mirroring FavoriteTimeframesPatch.
func FavoriteChartStylesPatch(values []string) (Patch, error) {
	normalized, err := normalizeFavoriteChartStyles(values)
	if err != nil {
		return Patch{}, err
	}
	raw, err := json.Marshal(map[string]any{
		chartFavoriteStylesKey: normalized,
	})
	if err != nil {
		return Patch{}, fmt.Errorf("%w: marshal favorite chart styles: %v", ErrBadPatch, err)
	}
	chart := json.RawMessage(raw)
	return Patch{Chart: &chart}, nil
}

// normalizeFavoriteChartStyles deduplicates and sorts into menu order.
//
// The star column must not reorder the menu itself (measured TV behaviour), but
// the *stored* list is still kept in catalogue order so two devices that starred
// the same styles in different orders converge on one representation.
func normalizeFavoriteChartStyles(values []string) ([]string, error) {
	if values == nil {
		return nil, fmt.Errorf("%w: styles is required", ErrBadPatch)
	}

	seen := make(map[string]struct{}, len(values))
	normalized := make([]string, 0, len(values))
	for _, style := range values {
		rank, known := chartStyleIds[style]
		if !known {
			return nil, fmt.Errorf("%w: unsupported chart style %q", ErrBadPatch, style)
		}
		if _, duplicate := seen[style]; duplicate {
			continue
		}
		seen[style] = struct{}{}
		normalized = append(normalized, style)
		_ = rank
	}

	sort.SliceStable(normalized, func(i, j int) bool {
		return chartStyleIds[normalized[i]] < chartStyleIds[normalized[j]]
	})
	return normalized, nil
}

// FavoriteTimeframes is the chart toolbar's ordered set of starred intervals.
// It deliberately lives in the existing chart settings document so it shares
// the same user ownership and cross-device persistence as other preferences.
type FavoriteTimeframes struct {
	Timeframes []string `json:"timeframes"`
}

type FavoriteTimeframesWrite struct {
	Timeframes []string `json:"timeframes"`
}

func EmptyDocument() Document {
	return Document{
		UI:            cloneRaw(defaultUIJSON),
		SMC:           cloneRaw(defaultSMCJSON),
		Chart:         cloneRaw(defaultChartJSON),
		Notifications: cloneRaw(emptyJSON),
	}
}

func NormalizeDocument(doc Document) Document {
	return Document{
		UI:            normalizeSectionWithDefaults(doc.UI, defaultUIJSON),
		SMC:           normalizeSectionWithDefaults(doc.SMC, defaultSMCJSON),
		Chart:         normalizeSectionWithDefaults(doc.Chart, defaultChartJSON),
		Notifications: normalizeSection(doc.Notifications),
	}
}

func ApplyPatch(base Document, patch Patch) (Document, error) {
	base = NormalizeDocument(base)
	var err error

	if patch.UI != nil {
		base.UI, err = mergeJSONObjects(base.UI, *patch.UI)
		if err != nil {
			return Document{}, err
		}
	}
	if patch.SMC != nil {
		base.SMC, err = mergeJSONObjects(base.SMC, *patch.SMC)
		if err != nil {
			return Document{}, err
		}
	}
	if patch.Chart != nil {
		base.Chart, err = mergeJSONObjects(base.Chart, *patch.Chart)
		if err != nil {
			return Document{}, err
		}
	}
	if patch.Notifications != nil {
		base.Notifications, err = mergeJSONObjects(base.Notifications, *patch.Notifications)
		if err != nil {
			return Document{}, err
		}
	}
	return base, nil
}

// FavoriteTimeframesFromDocument extracts a safe, canonical favorite list.
// Older rows do not have the chart field yet, so they receive the UI defaults.
// An explicit empty array remains empty and means the user has unstarred every
// interval.
func FavoriteTimeframesFromDocument(doc Document) FavoriteTimeframes {
	var chart map[string]json.RawMessage
	if err := json.Unmarshal(normalizeSection(doc.Chart), &chart); err != nil {
		return FavoriteTimeframes{Timeframes: cloneStrings(defaultFavoriteTimeframes)}
	}

	raw, ok := chart[chartFavoriteTimeframesKey]
	if !ok {
		return FavoriteTimeframes{Timeframes: cloneStrings(defaultFavoriteTimeframes)}
	}

	var values []string
	if err := json.Unmarshal(raw, &values); err != nil || values == nil {
		return FavoriteTimeframes{Timeframes: cloneStrings(defaultFavoriteTimeframes)}
	}

	normalized, err := normalizeFavoriteTimeframes(values)
	if err != nil {
		return FavoriteTimeframes{Timeframes: cloneStrings(defaultFavoriteTimeframes)}
	}
	return FavoriteTimeframes{Timeframes: normalized}
}

// FavoriteTimeframesPatch validates and serializes an update without replacing
// unrelated chart settings such as style or scale preferences.
func FavoriteTimeframesPatch(values []string) (Patch, error) {
	normalized, err := normalizeFavoriteTimeframes(values)
	if err != nil {
		return Patch{}, err
	}
	raw, err := json.Marshal(map[string]any{
		chartFavoriteTimeframesKey: normalized,
	})
	if err != nil {
		return Patch{}, fmt.Errorf("%w: marshal favorite timeframes: %v", ErrBadPatch, err)
	}
	chart := json.RawMessage(raw)
	return Patch{Chart: &chart}, nil
}

func normalizeFavoriteTimeframes(values []string) ([]string, error) {
	if values == nil {
		return nil, fmt.Errorf("%w: timeframes is required", ErrBadPatch)
	}

	seen := make(map[string]struct{}, len(values))
	normalized := make([]string, 0, len(values))
	for _, timeframe := range values {
		if !isFavoriteTimeframe(timeframe) {
			return nil, fmt.Errorf("%w: unsupported timeframe %q", ErrBadPatch, timeframe)
		}
		if _, duplicate := seen[timeframe]; duplicate {
			continue
		}
		seen[timeframe] = struct{}{}
		// Collect in first-seen order so custom widths keep the order the user
		// starred them, exactly like the toolbar's stable sort.
		normalized = append(normalized, timeframe)
	}

	sort.SliceStable(normalized, func(i, j int) bool {
		leftRank, leftCatalogued := favoriteTimeframeOrder[normalized[i]]
		rightRank, rightCatalogued := favoriteTimeframeOrder[normalized[j]]
		switch {
		case leftCatalogued && rightCatalogued:
			return leftRank < rightRank
		case leftCatalogued:
			return true
		case rightCatalogued:
			return false
		default:
			return false
		}
	})
	return normalized, nil
}

func cloneStrings(values []string) []string {
	out := make([]string, len(values))
	copy(out, values)
	return out
}

func normalizeSection(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || string(raw) == "null" {
		return cloneRaw(emptyJSON)
	}
	return cloneRaw(raw)
}

func normalizeSectionWithDefaults(raw json.RawMessage, defaults json.RawMessage) json.RawMessage {
	raw = normalizeSection(raw)
	merged, err := mergeJSONObjects(defaults, raw)
	if err != nil {
		return cloneRaw(defaults)
	}
	return merged
}

func cloneRaw(raw json.RawMessage) json.RawMessage {
	out := make(json.RawMessage, len(raw))
	copy(out, raw)
	return out
}

func mergeJSONObjects(baseRaw, patchRaw json.RawMessage) (json.RawMessage, error) {
	baseMap, err := rawObject(baseRaw)
	if err != nil {
		return nil, err
	}
	patchMap, err := rawObject(patchRaw)
	if err != nil {
		return nil, err
	}
	merged := deepMerge(baseMap, patchMap)
	out, err := json.Marshal(merged)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal merged settings: %v", ErrBadPatch, err)
	}
	return json.RawMessage(out), nil
}

func rawObject(raw json.RawMessage) (map[string]any, error) {
	raw = normalizeSection(raw)
	var obj map[string]any
	if err := json.Unmarshal(raw, &obj); err != nil {
		return nil, fmt.Errorf("%w: invalid JSON object", ErrBadPatch)
	}
	if obj == nil {
		return nil, fmt.Errorf("%w: section must be a JSON object", ErrBadPatch)
	}
	return obj, nil
}

func deepMerge(base, patch map[string]any) map[string]any {
	out := make(map[string]any, len(base)+len(patch))
	for k, v := range base {
		out[k] = v
	}
	for k, patchValue := range patch {
		if patchObj, ok := patchValue.(map[string]any); ok {
			if baseObj, ok := out[k].(map[string]any); ok {
				out[k] = deepMerge(baseObj, patchObj)
				continue
			}
		}
		out[k] = patchValue
	}
	return out
}
