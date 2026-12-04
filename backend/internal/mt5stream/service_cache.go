package mt5stream

import (
	"math"
	"sort"
	"time"
)

func (s *Service) cachedHistory(symbol, timeframe string, limit int, before int64) []Candle {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return limitCandles(s.history[historyKey(symbol, timeframe)], limit, before)
}

func (s *Service) recordHistoryPage(
	symbol, timeframe string,
	before int64,
	limit int,
	candles []Candle,
	hasMore *bool,
) {
	if before <= 0 || len(candles) == 0 {
		return
	}
	normalized := normalizeCandles(candles)
	if len(normalized) == 0 || normalized[len(normalized)-1].Time >= before {
		return
	}
	coverage := historyPageCoverage{
		Limit:     clampLimit(limit),
		HasMore:   cloneBoolPointer(hasMore),
		FirstTime: normalized[0].Time,
		LastTime:  normalized[len(normalized)-1].Time,
	}
	key := historyKey(symbol, timeframe)
	s.mu.Lock()
	defer s.mu.Unlock()
	pages := s.historyPages[key]
	if pages == nil {
		pages = make(map[int64]historyPageCoverage)
		s.historyPages[key] = pages
	}
	if existing, ok := pages[before]; ok && existing.Limit > coverage.Limit {
		return
	}
	if _, exists := pages[before]; !exists && len(pages) >= maxHistoryPagesPerKey {
		// Evict the farthest-left cursor first. Re-requesting it is safe and keeps
		// the bounded map focused on the part of history users are most likely to
		// revisit while panning.
		var oldestCursor int64
		first := true
		for cursor := range pages {
			if first || cursor < oldestCursor {
				oldestCursor = cursor
				first = false
			}
		}
		if !first {
			delete(pages, oldestCursor)
		}
	}
	pages[before] = coverage
}

// cachedHistoryPage only trusts a cursor that was itself loaded from MT5. A
// merged cache may contain disjoint latest/Go-to islands, so newest>=before is
// not evidence that all candles immediately left of before were fetched.
func (s *Service) cachedHistoryPage(
	symbol, timeframe string,
	before int64,
	limit int,
) (historyPageCoverage, bool) {
	if before <= 0 {
		return historyPageCoverage{}, false
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	coverage, ok := s.historyPages[historyKey(symbol, timeframe)][before]
	if !ok || coverage.Limit < clampLimit(limit) || coverage.FirstTime <= 0 || coverage.LastTime >= before {
		return historyPageCoverage{}, false
	}
	return coverage, true
}

func (s *Service) cachedHistoryPageCandles(
	symbol, timeframe string,
	coverage historyPageCoverage,
	limit int,
) ([]Candle, *bool) {
	s.mu.RLock()
	cached := append([]Candle(nil), s.history[historyKey(symbol, timeframe)]...)
	s.mu.RUnlock()
	requestedLimit := clampLimit(limit)
	page := make([]Candle, 0, min(requestedLimit, len(cached)))
	for _, candle := range cached {
		if candle.Time >= coverage.FirstTime && candle.Time <= coverage.LastTime {
			page = append(page, candle)
		}
	}
	hasMore := cloneBoolPointer(coverage.HasMore)
	if len(page) > requestedLimit {
		// The exact cursor was previously loaded with a larger page. Returning
		// only its newest subset necessarily leaves cached candles to the left,
		// even when MT5 reported that the original larger page hit the boundary.
		more := true
		hasMore = &more
		page = page[len(page)-requestedLimit:]
	}
	return page, hasMore
}

func cloneBoolPointer(value *bool) *bool {
	if value == nil {
		return nil
	}
	copyValue := *value
	return &copyValue
}

func minimumFreshBarTime(tickTime int64, timeframe string) int64 {
	tfSec := timeframeSeconds(timeframe)
	if tickTime <= 0 || tfSec <= 0 {
		return 0
	}
	if timeframe == "1M" {
		tick := time.Unix(tickTime, 0).UTC()
		monthStart := time.Date(tick.Year(), tick.Month(), 1, 0, 0, 0, 0, time.UTC)
		return monthStart.Add(-48 * time.Hour).Unix()
	}
	return tickTime - tfSec + 1
}

func (s *Service) historyFreshness(
	symbol, timeframe string,
	candles []Candle,
) (known bool, stale bool, lastBar, minimum int64) {
	for _, candle := range candles {
		if candle.Time > lastBar {
			lastBar = candle.Time
		}
	}
	s.mu.RLock()
	tick, ok := s.ticks[symbol]
	connected := s.connected
	s.mu.RUnlock()
	if !connected || !ok || tick.Timestamp <= 0 || timeframeSeconds(timeframe) <= 0 {
		return false, false, lastBar, 0
	}
	minimum = minimumFreshBarTime(tick.Timestamp, timeframe)
	return true, lastBar < minimum, lastBar, minimum
}

// historyIsFresh reports whether the cached candles include the bar containing
// the newest MT5 tick. Unknown freshness remains usable, but is never exposed as
// positive freshness evidence.
func (s *Service) historyIsFresh(symbol, timeframe string, candles []Candle) bool {
	known, stale, _, _ := s.historyFreshness(symbol, timeframe, candles)
	return !known || !stale
}

func (s *Service) annotateSnapshotFreshness(
	snapshot *HistorySnapshot,
	symbol, timeframe string,
	candles []Candle,
) {
	known, stale, lastBar, minimum := s.historyFreshness(symbol, timeframe, candles)
	snapshot.FreshnessKnown = cloneBoolPointer(&known)
	snapshot.LastBarTime = lastBar
	snapshot.MinimumFreshBarTime = minimum
	if known && stale {
		snapshot.Stale = true
	}
}

func (s *Service) applyMessageFreshness(
	snapshot *HistorySnapshot,
	msg HistoryMessage,
	symbol, timeframe string,
	candles []Candle,
) {
	if msg.FreshnessKnown == nil && msg.Stale == nil && msg.LastBarTime == 0 && msg.MinimumFreshBarTime == 0 {
		// During a rolling deploy an older bridge omits the freshness contract.
		// Add local evidence when a streamed tick exists; otherwise leave the
		// fields absent so legacy clients keep their prior behavior.
		known, stale, lastBar, minimum := s.historyFreshness(symbol, timeframe, candles)
		if known {
			snapshot.FreshnessKnown = cloneBoolPointer(&known)
			snapshot.LastBarTime = lastBar
			snapshot.MinimumFreshBarTime = minimum
			if stale {
				snapshot.Stale = true
			}
		}
	} else {
		snapshot.FreshnessKnown = cloneBoolPointer(msg.FreshnessKnown)
		snapshot.LastBarTime = msg.LastBarTime
		snapshot.MinimumFreshBarTime = msg.MinimumFreshBarTime
		if msg.Stale != nil && *msg.Stale {
			snapshot.Stale = true
		}
	}
	snapshot.RefreshExhausted = snapshot.RefreshExhausted || msg.RefreshExhausted
}

func (s *Service) historyMessageIsStale(
	msg HistoryMessage,
	symbol, timeframe string,
	candles []Candle,
) bool {
	if msg.FreshnessKnown != nil && *msg.FreshnessKnown && msg.MinimumFreshBarTime > 0 {
		lastBar := msg.LastBarTime
		if lastBar == 0 {
			for _, candle := range candles {
				if candle.Time > lastBar {
					lastBar = candle.Time
				}
			}
		}
		return lastBar < msg.MinimumFreshBarTime
	}
	if msg.Stale != nil {
		return *msg.Stale
	}
	return !s.historyIsFresh(symbol, timeframe, candles)
}

func (s *Service) historyMessageIsAuthoritative(
	msg HistoryMessage,
	symbol, timeframe string,
	candles []Candle,
) bool {
	if msg.FreshnessKnown != nil {
		if !*msg.FreshnessKnown {
			return false
		}
		lastBar := msg.LastBarTime
		if lastBar == 0 {
			for _, candle := range candles {
				if candle.Time > lastBar {
					lastBar = candle.Time
				}
			}
		}
		if msg.MinimumFreshBarTime <= 0 || lastBar < msg.MinimumFreshBarTime {
			return false
		}
		return msg.Stale == nil || !*msg.Stale
	}
	if msg.Stale != nil {
		return !*msg.Stale
	}
	known, stale, _, _ := s.historyFreshness(symbol, timeframe, candles)
	if known {
		return !stale
	}
	// A bridge predating the freshness fields has no explicit evidence. Keep
	// rolling-upgrade compatibility; the current bridge always sends known=false
	// when it cannot verify the latest window.
	return true
}

func timeframeSeconds(timeframe string) int64 {
	switch timeframe {
	case "1m":
		return 60
	case "3m":
		return 180
	case "5m":
		return 300
	case "15m":
		return 900
	case "30m":
		return 1800
	case "1H":
		return 3600
	case "2H":
		return 7200
	case "4H":
		return 14400
	case "1D":
		return 86400
	case "1W":
		return 604800
	case "1M":
		// Monthly bars ("1M", not "1m") use calendar freshness above. This
		// nominal duration remains useful for look-ahead sizing elsewhere.
		return 2678400
	default:
		return 0
	}
}

func (s *Service) historySnapshot(symbol, timeframe string, candles []Candle, err string) HistorySnapshot {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if candles == nil {
		candles = []Candle{}
	}
	return HistorySnapshot{
		Connected: s.connected,
		BridgeURL: s.cfg.BridgeURL,
		Source:    s.source,
		Symbol:    symbol,
		Timeframe: timeframe,
		Candles:   candles,
		UpdatedAt: s.updatedAt,
		LastError: firstNonEmpty(err, s.lastErr),
	}
}

func normalizeTimeframe(timeframe string) string {
	switch timeframe {
	case "1m", "3m", "5m", "15m", "30m", "1H", "2H", "4H", "1D", "1W", "1M":
		return timeframe
	case "1h":
		return "1H"
	case "2h":
		return "2H"
	case "4h":
		return "4H"
	case "1d":
		return "1D"
	case "1w":
		return "1W"
	case "1mo":
		return "1M"
	default:
		return ""
	}
}

func clampLimit(limit int) int {
	if limit <= 0 {
		return 1500
	}
	if limit > 5000 {
		return 5000
	}
	return limit
}

func limitCandles(candles []Candle, limit int, before int64) []Candle {
	if len(candles) == 0 {
		return []Candle{}
	}
	normalized := normalizeCandles(candles)
	filtered := make([]Candle, 0, len(normalized))
	for _, candle := range normalized {
		if before > 0 && candle.Time >= before {
			continue
		}
		filtered = append(filtered, candle)
	}
	if len(filtered) > limit {
		filtered = filtered[len(filtered)-limit:]
	}
	return append([]Candle(nil), filtered...)
}

func limitCandlesAround(
	candles []Candle,
	limit int,
	requestedTime int64,
) ([]Candle, int64) {
	if len(candles) == 0 || requestedTime <= 0 {
		return []Candle{}, 0
	}
	sorted := sortCandlesCopy(candles)
	resolvedIndex := sort.Search(len(sorted), func(index int) bool {
		return sorted[index].Time >= requestedTime
	})
	if resolvedIndex >= len(sorted) {
		return []Candle{}, 0
	}
	limit = clampLimit(limit)
	leftCount := limit / 2
	start := resolvedIndex - leftCount
	if start < 0 {
		start = 0
	}
	end := start + limit
	if end > len(sorted) {
		end = len(sorted)
		start = end - limit
		if start < 0 {
			start = 0
		}
	}
	return append([]Candle(nil), sorted[start:end]...), sorted[resolvedIndex].Time
}

func mergeCandles(existing []Candle, incoming []Candle) []Candle {
	if len(existing) == 0 {
		return sortCandlesCopy(incoming)
	}
	if len(incoming) == 0 {
		return sortCandlesCopy(existing)
	}

	byTime := make(map[int64]Candle, len(existing)+len(incoming))
	for _, candle := range existing {
		byTime[candle.Time] = candle
	}
	for _, candle := range incoming {
		byTime[candle.Time] = candle
	}

	merged := make([]Candle, 0, len(byTime))
	for _, candle := range byTime {
		merged = append(merged, candle)
	}
	sort.Slice(merged, func(i, j int) bool {
		return merged[i].Time < merged[j].Time
	})
	return merged
}

func sortCandlesCopy(candles []Candle) []Candle {
	return normalizeCandles(candles)
}

// usableCandle reports whether a bridge bar carries usable price information.
//
// MT5 values reach Go unchecked: the Python bridge serialises
// float(row["high"]) straight from copy_rates_* (mt5_server.py), so a
// degenerate bar can arrive with an inverted or NaN range. lightweight-charts
// draws inverted wicks from such a bar, and because the bar is cached by time
// it would be re-served on every later read of the same series. Bars with no
// usable OHLC are dropped at this single choke point instead.
func usableCandle(candle Candle) bool {
	if candle.Time <= 0 {
		return false
	}
	if !isFiniteNumber(candle.Open) ||
		!isFiniteNumber(candle.High) ||
		!isFiniteNumber(candle.Low) ||
		!isFiniteNumber(candle.Close) {
		return false
	}
	// Volume is informational; a missing volume must not discard a valid bar.
	// normalizeCandles coerces it to zero before caching.
	if candle.High < candle.Low {
		return false
	}
	if candle.Open > candle.High || candle.Open < candle.Low {
		return false
	}
	if candle.Close > candle.High || candle.Close < candle.Low {
		return false
	}
	return true
}

func isFiniteNumber(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

func normalizeCandles(candles []Candle) []Candle {
	if len(candles) == 0 {
		return []Candle{}
	}
	byTime := make(map[int64]Candle, len(candles))
	for _, candle := range candles {
		if !usableCandle(candle) {
			continue
		}
		if !isFiniteNumber(candle.Volume) {
			candle.Volume = 0
		}
		byTime[candle.Time] = candle
	}
	normalized := make([]Candle, 0, len(byTime))
	for _, candle := range byTime {
		normalized = append(normalized, candle)
	}
	sort.Slice(normalized, func(i, j int) bool {
		return normalized[i].Time < normalized[j].Time
	})
	return normalized
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}

