package mt5stream

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"
)

func (s *Service) run(ctx context.Context) {
	backoff := s.reconnectMin
	for ctx.Err() == nil {
		conn, err := s.dial(ctx)
		if err != nil {
			s.setDisconnected(fmt.Sprintf("dial MT5 bridge: %v", err))
			if !sleepContext(ctx, backoff) {
				return
			}
			backoff = s.nextBackoff(backoff)
			continue
		}

		backoff = s.reconnectMin
		s.setConnected()
		s.setConn(conn)
		if err := s.readLoop(ctx, conn); err != nil && ctx.Err() == nil {
			s.setDisconnected(fmt.Sprintf("read MT5 bridge: %v", err))
		}
		s.clearConn(conn)
		_ = conn.Close()

		if ctx.Err() != nil {
			return
		}
		if !sleepContext(ctx, backoff) {
			return
		}
		backoff = s.nextBackoff(backoff)
	}
}

func (s *Service) dial(ctx context.Context) (*websocket.Conn, error) {
	dialer := websocket.Dialer{
		HandshakeTimeout: s.cfg.DialTimeout,
		Proxy:            http.ProxyFromEnvironment,
	}
	conn, _, err := dialer.DialContext(ctx, s.cfg.BridgeURL, nil)
	if err != nil {
		return nil, err
	}
	conn.SetReadLimit(s.readLimitBytes)
	return conn, nil
}

func (s *Service) readLoop(ctx context.Context, conn *websocket.Conn) error {
	closeDone := make(chan struct{})
	go func() {
		select {
		case <-ctx.Done():
			deadline := time.Now().Add(time.Second)
			_ = conn.WriteControl(
				websocket.CloseMessage,
				websocket.FormatCloseMessage(websocket.CloseNormalClosure, "shutdown"),
				deadline,
			)
			_ = conn.Close()
		case <-closeDone:
		}
	}()
	defer close(closeDone)

	for {
		_, payload, err := conn.ReadMessage()
		if err != nil {
			return err
		}

		var header inboundMessage
		if err := json.Unmarshal(payload, &header); err != nil {
			return fmt.Errorf("decode MT5 message header: %w", err)
		}
		switch header.Type {
		case "symbols":
			var catalog SymbolCatalog
			if err := json.Unmarshal(payload, &catalog); err != nil {
				return fmt.Errorf("decode MT5 symbols: %w", err)
			}
			s.applyCatalog(catalog)
		case "tick", "":
			var tick Tick
			if err := json.Unmarshal(payload, &tick); err != nil {
				return fmt.Errorf("decode MT5 tick: %w", err)
			}
			s.applyTick(tick)
		case "history":
			var history HistoryMessage
			if err := json.Unmarshal(payload, &history); err != nil {
				return fmt.Errorf("decode MT5 history: %w", err)
			}
			s.applyHistory(history)
		case "market_status":
			var status bridgeMarketStatusMessage
			if err := json.Unmarshal(payload, &status); err != nil {
				return fmt.Errorf("decode MT5 market status: %w", err)
			}
			s.applyMarketStatuses(status)
		default:
			log.Debug().Str("type", header.Type).Msg("ignored MT5 bridge message")
		}
	}
}

func (s *Service) applyCatalog(catalog SymbolCatalog) {
	s.mu.Lock()
	s.connected = true
	s.lastErr = ""
	s.source = catalog.Source
	if s.source == "" {
		s.source = "mt5"
	}
	s.count = catalog.Count
	if s.count == 0 {
		s.count = len(catalog.Symbols)
	}
	s.streamSymbols = append([]string(nil), catalog.StreamSymbols...)
	s.symbols = append([]Symbol(nil), catalog.Symbols...)
	s.updatedAt = time.Now().UTC()
	count := s.count
	streamCount := len(s.streamSymbols)
	s.mu.Unlock()
	log.Info().
		Int("count", count).
		Int("stream_symbols", streamCount).
		Msg("loaded MT5 symbol catalog")
	s.syncStreamSymbols()
}

func (s *Service) applyTick(tick Tick) {
	key := normalizeSymbol(tick.Symbol)
	if key == "" {
		return
	}
	if tick.Source == "" {
		tick.Source = "mt5"
	}
	tick.Symbol = key
	if tick.ReceivedAt <= 0 {
		tick.ReceivedAt = time.Now().UTC().UnixMilli()
	}

	s.mu.Lock()
	s.connected = true
	s.lastErr = ""
	s.source = tick.Source
	s.ticks[key] = tick
	history := append(s.tickHistory[key], tick)
	if len(history) > maxRetainedTicksPerSymbol {
		history = append([]Tick(nil), history[len(history)-maxRetainedTicksPerSymbol:]...)
	}
	s.tickHistory[key] = history
	s.updatedAt = time.Now().UTC()

	subscribers := make([]*TickSubscriber, 0, len(s.subscribers))
	for _, subscriber := range s.subscribers {
		if subscriber.matches(key) {
			subscribers = append(subscribers, subscriber)
		}
	}
	updatedAt := s.updatedAt
	s.mu.Unlock()

	message := TickStreamMessage{
		Type:      "tick",
		Connected: true,
		Source:    tick.Source,
		Tick:      &tick,
		UpdatedAt: updatedAt,
	}
	for _, subscriber := range subscribers {
		subscriber.enqueue(message)
	}
}

func (s *Service) applyMarketStatuses(message bridgeMarketStatusMessage) {
	source := firstNonEmpty(message.Source, "mt5-mql5-session")
	sessions := make([]MarketStatus, 0, len(message.Statuses))
	for _, item := range message.Statuses {
		status := normalizeMarketStatus(item.public())
		if status.Symbol == "" {
			continue
		}
		status.Source = source
		sessions = append(sessions, status)
	}

	updatedAt := time.Now().UTC()
	s.mu.Lock()
	s.connected = true
	s.lastErr = ""
	accepted := sessions[:0]
	for _, status := range sessions {
		current, exists := s.marketStatuses[status.Symbol]
		if exists && marketStatusIsOlder(status, current) {
			continue
		}
		s.marketStatuses[status.Symbol] = status
		accepted = append(accepted, status)
	}
	sessions = accepted
	if len(sessions) > 0 {
		s.marketStatusSource = source
	}
	s.updatedAt = updatedAt
	subscribers := make([]*TickSubscriber, 0, len(s.subscribers))
	for _, subscriber := range s.subscribers {
		subscribers = append(subscribers, subscriber)
	}
	s.mu.Unlock()

	if len(sessions) == 0 {
		return
	}
	for _, subscriber := range subscribers {
		filtered := make([]MarketStatus, 0, len(sessions))
		for _, status := range sessions {
			if subscriber.matches(status.Symbol) {
				filtered = append(filtered, status)
			}
		}
		if len(filtered) == 0 {
			continue
		}
		subscriber.enqueue(TickStreamMessage{
			Type:      "market_status",
			Connected: true,
			Source:    source,
			Sessions:  filtered,
			UpdatedAt: updatedAt,
		})
	}
}

func (s *Service) applyHistory(history HistoryMessage) {
	symbol := normalizeSymbol(history.Symbol)
	timeframe := normalizeTimeframe(history.Timeframe)
	if history.Source == "" {
		history.Source = "mt5"
	}
	history.Symbol = symbol
	history.Timeframe = timeframe
	history.Candles = normalizeCandles(history.Candles)

	s.mu.Lock()
	// A request-scoped response is allowed to mutate the cache only while its
	// waiter is still registered. If the waiter timed out/cancelled, MT5 may
	// still deliver a late response after `history.cancel`; accepting it could
	// overwrite a newer authoritative candle with an older background value.
	// Push/preload history has no request id and remains accepted.
	pending := s.pendingHistory[history.RequestID]
	accepted := history.RequestID == "" || pending != nil
	if accepted && symbol != "" && timeframe != "" && history.Error == "" {
		key := historyKey(symbol, timeframe)
		if historyResponseNeedsConservativeMerge(history) {
			s.history[key] = mergeHistoryPreservingExisting(s.history[key], history.Candles)
		} else {
			s.history[key] = mergeCandles(s.history[key], history.Candles)
		}
		s.connected = true
		s.lastErr = ""
		s.source = history.Source
		s.updatedAt = time.Now().UTC()
	}
	if history.RequestID != "" {
		delete(s.pendingHistory, history.RequestID)
	}
	s.mu.Unlock()

	if pending != nil {
		select {
		case pending <- history:
		default:
		}
	}
}

// A stale/unknown MT5 response can contain older OHLC values for timestamps
// that are already cached from a newer read. Keep those existing values while
// still retaining genuinely new timestamps for first paint/recovery.
func historyResponseNeedsConservativeMerge(history HistoryMessage) bool {
	if history.RefreshExhausted || (history.Stale != nil && *history.Stale) {
		return true
	}
	if history.FreshnessKnown != nil && !*history.FreshnessKnown {
		return true
	}
	if history.FreshnessKnown != nil && *history.FreshnessKnown {
		if history.MinimumFreshBarTime <= 0 {
			return true
		}
		lastBar := history.LastBarTime
		if lastBar == 0 {
			for _, candle := range history.Candles {
				if candle.Time > lastBar {
					lastBar = candle.Time
				}
			}
		}
		return lastBar < history.MinimumFreshBarTime
	}
	return false
}

func mergeHistoryPreservingExisting(existing, incoming []Candle) []Candle {
	if len(existing) == 0 {
		return normalizeCandles(incoming)
	}
	if len(incoming) == 0 {
		return normalizeCandles(existing)
	}
	existingTimes := make(map[int64]struct{}, len(existing))
	for _, candle := range existing {
		existingTimes[candle.Time] = struct{}{}
	}
	newCandles := make([]Candle, 0, len(incoming))
	for _, candle := range incoming {
		if _, exists := existingTimes[candle.Time]; exists {
			continue
		}
		newCandles = append(newCandles, candle)
	}
	return mergeCandles(existing, newCandles)
}

