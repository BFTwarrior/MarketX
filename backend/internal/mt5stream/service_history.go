package mt5stream

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"
)

var firstPaintHistoryLimits = map[string]int{
	"1m":  300,
	"3m":  300,
	"5m":  300,
	"15m": 240,
	"30m": 200,
	"1H":  180,
	"2H":  160,
	"4H":  120,
	"1D":  90,
	"1W":  52,
	"1M":  24,
}
func (s *Service) History(ctx context.Context, symbol, timeframe string, limit int, before int64, refresh bool) HistorySnapshot {
	symbol = normalizeSymbol(symbol)
	timeframe = normalizeTimeframe(timeframe)
	limit = clampLimit(limit)

	if symbol == "" || timeframe == "" {
		return HistorySnapshot{
			Connected: false,
			BridgeURL: s.cfg.BridgeURL,
			Source:    "mt5",
			Symbol:    symbol,
			Timeframe: timeframe,
			Candles:   []Candle{},
			LastError: "symbol and timeframe are required",
		}
	}
	if refresh && before == 0 {
		// A stale ordinary read may have started a larger background
		// revalidation just before the browser's authoritative refresh. Do not
		// leave the single MT5 history slot occupied by that lower-priority
		// request; its response could otherwise arrive after this call and make
		// the forming bar regress.
		s.cancelBackgroundHistoryRefresh(symbol, timeframe)
	}

	// Serve known data immediately for ordinary (non-refresh) reads. An explicit
	// refresh request is a synchronous read-through: callers using
	// `refresh=true` must not receive a stale window while MT5 is being refreshed.
	// Older pagination also waits for MT5 because returning a stale page would
	// duplicate the current viewport instead of extending the left edge.
	candles := s.cachedHistory(symbol, timeframe, limit, before)
	if before > 0 {
		if coverage, ok := s.cachedHistoryPage(symbol, timeframe, before, limit); ok {
			pageCandles, hasMore := s.cachedHistoryPageCandles(symbol, timeframe, coverage, limit)
			snapshot := s.historySnapshot(symbol, timeframe, pageCandles, "")
			snapshot.HasMore = hasMore
			return snapshot
		}
	} else if len(candles) > 0 && !refresh {
		freshnessKnown, stale, _, _ := s.historyFreshness(symbol, timeframe, candles)
		if freshnessKnown && !stale {
			snapshot := s.historySnapshot(symbol, timeframe, candles, "")
			s.annotateSnapshotFreshness(&snapshot, symbol, timeframe, candles)
			snapshot.RefreshPending = s.backgroundHistoryRefreshPending(symbol, timeframe)
			return snapshot
		}
		// Keep the chart responsive while MT5 warms or refreshes rates. The
		// background request updates the Go cache; the next frontend refresh
		// receives fresh bars without making this HTTP call wait behind the
		// single-threaded MT5 history bridge.
		s.refreshHistoryAsync(symbol, timeframe, limit, before)
		snapshot := s.historySnapshot(symbol, timeframe, candles, "")
		snapshot.Stale = freshnessKnown && stale
		snapshot.RefreshPending = true
		s.annotateSnapshotFreshness(&snapshot, symbol, timeframe, candles)
		return snapshot
	}

	requestLimit := limit
	if before == 0 && !refresh && len(candles) == 0 {
		requestLimit = firstPaintHistoryLimit(timeframe, limit)
	}
	msg, err := s.requestHistory(ctx, symbol, timeframe, requestLimit, before, 0, refresh)
	if err != nil {
		if candles := s.cachedHistory(symbol, timeframe, limit, before); before == 0 && len(candles) > 0 {
			snapshot := s.historySnapshot(symbol, timeframe, candles, err.Error())
			snapshot.Stale = true
			s.annotateSnapshotFreshness(&snapshot, symbol, timeframe, candles)
			return snapshot
		}
		snapshot := s.historySnapshot(symbol, timeframe, []Candle{}, err.Error())
		snapshot.Stale = refresh
		snapshot.HasMore = nil
		return snapshot
	}
	if msg.Error != "" {
		if candles := s.cachedHistory(symbol, timeframe, limit, before); before == 0 && len(candles) > 0 {
			snapshot := s.historySnapshot(symbol, timeframe, candles, msg.Error)
			snapshot.Stale = true
			s.annotateSnapshotFreshness(&snapshot, symbol, timeframe, candles)
			return snapshot
		}
		snapshot := s.historySnapshot(symbol, timeframe, []Candle{}, msg.Error)
		snapshot.Stale = refresh
		snapshot.HasMore = msg.HasMore
		return snapshot
	}

	normalized := normalizeCandles(msg.Candles)
	if before > 0 && len(normalized) > 0 {
		s.recordHistoryPage(symbol, timeframe, before, limit, normalized, msg.HasMore)
	}
	if len(normalized) == 0 && before == 0 {
		fallback := s.cachedHistory(symbol, timeframe, limit, 0)
		message := "MT5 returned no latest history candles"
		snapshot := s.historySnapshot(symbol, timeframe, fallback, message)
		snapshot.Stale = true
		snapshot.RefreshExhausted = refresh || msg.RefreshExhausted
		s.applyMessageFreshness(&snapshot, msg, symbol, timeframe, fallback)
		return snapshot
	}

	resultCandles := limitCandles(normalized, limit, before)
	snapshot := s.historySnapshot(
		symbol,
		timeframe,
		resultCandles,
		"",
	)
	snapshot.HasMore = cloneBoolPointer(msg.HasMore)
	s.applyMessageFreshness(&snapshot, msg, symbol, timeframe, resultCandles)
	if before == 0 && !refresh && requestLimit < limit {
		// A cold native timeframe can make MT5 download/build its entire series
		// before returning. Request only enough bars to paint a useful viewport,
		// then fill the caller's complete countBack window on the existing
		// single-flight background path. Repeated HTTP polls keep serving the
		// seed from memory and never enqueue duplicate MT5 work.
		snapshot.RefreshPending = true
		s.refreshHistoryAsync(symbol, timeframe, limit, 0)
	}
	if before == 0 && !s.historyMessageIsAuthoritative(msg, symbol, timeframe, resultCandles) {
		stale := s.historyMessageIsStale(msg, symbol, timeframe, resultCandles)
		snapshot.Stale = stale
		snapshot.RefreshExhausted = msg.RefreshExhausted
		if refresh {
			fallback := s.cachedHistory(symbol, timeframe, limit, 0)
			if len(fallback) > 0 {
				snapshot.Candles = fallback
			}
			if stale {
				snapshot.LastError = "MT5 history refresh did not reach the current " + timeframe + " bar"
			} else {
				snapshot.LastError = "MT5 history refresh could not verify the current " + timeframe + " bar"
			}
		} else {
			snapshot.RefreshPending = true
			s.refreshHistoryAsync(symbol, timeframe, limit, 0)
		}
	}
	return snapshot
}

// CachedHistory returns only the in-memory backend window and never starts,
// joins, cancels, or waits for a native MT5 history request. Replay uses this
// read to make visible-chart activation an O(memory) operation before deciding
// whether a strict-before deep-history request is actually necessary.
func (s *Service) CachedHistory(symbol, timeframe string, limit int, before int64) HistorySnapshot {
	symbol = normalizeSymbol(symbol)
	timeframe = normalizeTimeframe(timeframe)
	limit = clampLimit(limit)
	if symbol == "" || timeframe == "" {
		return HistorySnapshot{
			Connected: false,
			BridgeURL: s.cfg.BridgeURL,
			Source:    "mt5",
			Symbol:    symbol,
			Timeframe: timeframe,
			Candles:   []Candle{},
			LastError: "symbol and timeframe are required",
		}
	}
	candles := s.cachedHistory(symbol, timeframe, limit, before)
	snapshot := s.historySnapshot(symbol, timeframe, candles, "")
	snapshot.RefreshPending = s.backgroundHistoryRefreshPending(symbol, timeframe)
	s.annotateSnapshotFreshness(&snapshot, symbol, timeframe, candles)
	return snapshot
}

func (s *Service) HistoryAround(
	ctx context.Context,
	symbol, timeframe string,
	limit int,
	requestedTime int64,
) HistorySnapshot {
	symbol = normalizeSymbol(symbol)
	timeframe = normalizeTimeframe(timeframe)
	limit = clampLimit(limit)

	if symbol == "" || timeframe == "" || requestedTime <= 0 {
		return HistorySnapshot{
			Connected:     false,
			BridgeURL:     s.cfg.BridgeURL,
			Source:        "mt5",
			Symbol:        symbol,
			Timeframe:     timeframe,
			Candles:       []Candle{},
			RequestedTime: requestedTime,
			LastError:     "symbol, timeframe, and a positive time are required",
		}
	}

	msg, err := s.requestHistory(ctx, symbol, timeframe, limit, 0, requestedTime, false)
	if err != nil {
		snapshot := s.historySnapshot(symbol, timeframe, []Candle{}, err.Error())
		snapshot.RequestedTime = requestedTime
		return snapshot
	}
	if msg.Error != "" {
		snapshot := s.historySnapshot(symbol, timeframe, []Candle{}, msg.Error)
		snapshot.RequestedTime = requestedTime
		return snapshot
	}

	candles, resolvedTime := limitCandlesAround(msg.Candles, limit, requestedTime)
	if resolvedTime == 0 {
		snapshot := s.historySnapshot(
			symbol,
			timeframe,
			candles,
			"MT5 returned no candle at or after the requested time",
		)
		snapshot.RequestedTime = requestedTime
		return snapshot
	}
	snapshot := s.historySnapshot(symbol, timeframe, candles, "")
	snapshot.RequestedTime = requestedTime
	snapshot.ResolvedTime = resolvedTime
	return snapshot
}

func (s *Service) requestHistory(
	ctx context.Context,
	symbol, timeframe string,
	limit int,
	before, around int64,
	refresh bool,
) (HistoryMessage, error) {
	key := historyRequestKey(symbol, timeframe, limit, before, around, refresh)
	flight, leader := s.joinHistoryFlight(key)
	if leader {
		requestCtx, cancel := context.WithTimeout(context.Background(), defaultHistoryRequestTimeout)
		s.mu.Lock()
		if s.historyFlights[key] == flight {
			flight.cancel = cancel
		}
		s.mu.Unlock()

		go func() {
			defer cancel()
			msg, err := s.performHistoryRequest(
				requestCtx,
				symbol,
				timeframe,
				limit,
				before,
				around,
				refresh,
			)
			s.finishHistoryFlight(key, flight, msg, err)
		}()
	}
	return s.waitForHistoryFlight(ctx, key, flight)
}

func (s *Service) waitForHistoryFlight(ctx context.Context, key string, flight *historyFlight) (HistoryMessage, error) {
	select {
	case <-flight.done:
		return flight.msg, flight.err
	case <-ctx.Done():
		s.leaveHistoryFlight(key, flight)
		return HistoryMessage{}, ctx.Err()
	}
}

func (s *Service) joinHistoryFlight(key string) (*historyFlight, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if flight := s.historyFlights[key]; flight != nil {
		flight.waiters++
		return flight, false
	}
	flight := &historyFlight{done: make(chan struct{}), waiters: 1}
	s.historyFlights[key] = flight
	return flight, true
}

func (s *Service) leaveHistoryFlight(key string, flight *historyFlight) {
	var cancel context.CancelFunc
	s.mu.Lock()
	if s.historyFlights[key] == flight {
		flight.waiters--
		if flight.waiters <= 0 {
			// Remove the abandoned flight immediately so a new active chart request
			// cannot join a canceled StrictMode/timeframe-switch request.
			delete(s.historyFlights, key)
			cancel = flight.cancel
		}
	}
	s.mu.Unlock()
	if cancel != nil {
		cancel()
	}
}

func (s *Service) finishHistoryFlight(key string, flight *historyFlight, msg HistoryMessage, err error) {
	flight.msg = msg
	flight.err = err
	close(flight.done)

	s.mu.Lock()
	if s.historyFlights[key] == flight {
		delete(s.historyFlights, key)
	}
	s.mu.Unlock()
}

func (s *Service) refreshHistoryAsync(symbol, timeframe string, limit int, before int64) {
	seriesKey := historyKey(symbol, timeframe)
	ctx, cancel := context.WithTimeout(context.Background(), defaultHistoryRequestTimeout)
	refresh := &backgroundHistoryRefresh{cancel: cancel}
	s.mu.Lock()
	if existing := s.backgroundRefresh[seriesKey]; existing != nil {
		s.mu.Unlock()
		cancel()
		return
	}
	s.backgroundRefresh[seriesKey] = refresh
	s.mu.Unlock()

	go func() {
		defer cancel()
		defer func() {
			s.mu.Lock()
			if s.backgroundRefresh[seriesKey] == refresh {
				delete(s.backgroundRefresh, seriesKey)
			}
			s.mu.Unlock()
		}()
		if _, err := s.requestHistory(ctx, symbol, timeframe, limit, before, 0, true); err != nil {
			log.Debug().
				Err(err).
				Str("symbol", symbol).
				Str("timeframe", timeframe).
				Int("limit", limit).
				Int64("before", before).
				Msg("refresh MT5 history")
		}
	}()
}

func (s *Service) cancelBackgroundHistoryRefresh(symbol, timeframe string) {
	seriesKey := historyKey(symbol, timeframe)
	s.mu.Lock()
	refresh := s.backgroundRefresh[seriesKey]
	if refresh != nil {
		delete(s.backgroundRefresh, seriesKey)
	}
	s.mu.Unlock()
	if refresh != nil && refresh.cancel != nil {
		refresh.cancel()
	}
}

func (s *Service) backgroundHistoryRefreshPending(symbol, timeframe string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.backgroundRefresh[historyKey(symbol, timeframe)] != nil
}

func (s *Service) performHistoryRequest(
	ctx context.Context,
	symbol, timeframe string,
	limit int,
	before, around int64,
	refresh bool,
) (HistoryMessage, error) {
	release, err := s.acquireHistorySlot(ctx)
	if err != nil {
		return HistoryMessage{}, err
	}
	defer release()

	id := "hist-" + strconv.FormatInt(time.Now().UnixNano(), 36)
	pending := make(chan HistoryMessage, 1)

	s.mu.Lock()
	conn := s.conn
	if conn == nil || !s.connected {
		lastErr := s.lastErr
		s.mu.Unlock()
		if lastErr == "" {
			lastErr = "MT5 bridge is not connected"
		}
		return HistoryMessage{}, fmt.Errorf("%s", lastErr)
	}
	s.pendingHistory[id] = pending
	s.mu.Unlock()

	payload := map[string]any{
		"type":      "history.request",
		"id":        id,
		"symbol":    symbol,
		"timeframe": timeframe,
		"limit":     limit,
	}
	if before > 0 {
		payload["before"] = before
	}
	if around > 0 {
		payload["around"] = around
	}
	if refresh && before == 0 && around == 0 {
		payload["refresh"] = true
	}

	err = s.writeBridge(conn, payload)
	if err != nil {
		s.mu.Lock()
		delete(s.pendingHistory, id)
		s.mu.Unlock()
		return HistoryMessage{}, fmt.Errorf("request MT5 history: %w", err)
	}

	timer := time.NewTimer(defaultHistoryRequestTimeout)
	defer timer.Stop()

	select {
	case msg, ok := <-pending:
		if !ok {
			return HistoryMessage{}, fmt.Errorf("MT5 bridge disconnected while loading history")
		}
		return msg, nil
	case <-ctx.Done():
		s.mu.Lock()
		delete(s.pendingHistory, id)
		s.mu.Unlock()
		s.cancelBridgeHistory(conn, id)
		return HistoryMessage{}, ctx.Err()
	case <-timer.C:
		s.mu.Lock()
		delete(s.pendingHistory, id)
		s.mu.Unlock()
		s.cancelBridgeHistory(conn, id)
		return HistoryMessage{}, fmt.Errorf("MT5 history request timed out after %s", defaultHistoryRequestTimeout)
	}
}

func (s *Service) cancelBridgeHistory(conn *websocket.Conn, id string) {
	if conn == nil || id == "" {
		return
	}
	payload := map[string]any{
		"type": "history.cancel",
		"id":   id,
	}
	err := s.writeBridge(conn, payload)
	if err != nil {
		log.Debug().Err(err).Str("request_id", id).Msg("cancel MT5 history")
	}
}

func (s *Service) acquireHistorySlot(ctx context.Context) (func(), error) {
	select {
	case s.historySlots <- struct{}{}:
		return func() { <-s.historySlots }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func historyKey(symbol, timeframe string) string {
	return normalizeSymbol(symbol) + ":" + normalizeTimeframe(timeframe)
}

func firstPaintHistoryLimit(timeframe string, requested int) int {
	requested = clampLimit(requested)
	limit := firstPaintHistoryLimits[normalizeTimeframe(timeframe)]
	if limit <= 0 || requested <= limit {
		return requested
	}
	return limit
}

func historyRequestKey(symbol, timeframe string, limit int, before, around int64, refresh bool) string {
	return historyKey(symbol, timeframe) + ":" + strconv.Itoa(limit) + ":" +
		strconv.FormatInt(before, 10) + ":" + strconv.FormatInt(around, 10) + ":" +
		strconv.FormatBool(refresh)
}

