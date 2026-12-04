package mt5stream

import (
	"sort"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"
)

func (s *Service) Snapshot() Snapshot {
	s.mu.RLock()
	defer s.mu.RUnlock()

	symbols := append([]Symbol(nil), s.symbols...)
	streamSymbols := append([]string(nil), s.streamSymbols...)
	return Snapshot{
		Connected:     s.connected,
		BridgeURL:     s.cfg.BridgeURL,
		Source:        s.source,
		Count:         s.count,
		StreamSymbols: streamSymbols,
		Symbols:       symbols,
		UpdatedAt:     s.updatedAt,
		LastError:     s.lastErr,
	}
}

func (s *Service) Ticks(symbols []string) TickSnapshot {
	s.ensureStreamSymbols(symbols)
	return s.ticksCached(symbols)
}

func (s *Service) ticksCached(symbols []string) TickSnapshot {
	s.mu.RLock()
	defer s.mu.RUnlock()

	ticks := make([]Tick, 0, len(s.ticks))
	if len(symbols) == 0 {
		for _, tick := range s.ticks {
			ticks = append(ticks, tick)
		}
	} else {
		seen := make(map[string]struct{}, len(symbols))
		for _, symbol := range symbols {
			resolved := resolveCachedSymbolLocked(normalizeSymbol(symbol), s.symbols, s.ticks)
			if resolved == "" {
				continue
			}
			if _, ok := seen[resolved]; ok {
				continue
			}
			seen[resolved] = struct{}{}
			if tick, ok := s.ticks[resolved]; ok {
				ticks = append(ticks, tick)
			}
		}
	}

	sort.SliceStable(ticks, func(i, j int) bool {
		return ticks[i].Symbol < ticks[j].Symbol
	})

	return TickSnapshot{
		Connected: s.connected,
		BridgeURL: s.cfg.BridgeURL,
		Source:    s.source,
		Ticks:     ticks,
		UpdatedAt: s.updatedAt,
		LastError: s.lastErr,
	}
}

func (s *Service) TicksSince(symbols []string, sinceMS int64) TickSnapshot {
	s.ensureStreamSymbols(symbols)

	s.mu.RLock()
	defer s.mu.RUnlock()

	requested := make(map[string]struct{}, len(symbols))
	hasRequestedSymbol := false
	for _, symbol := range symbols {
		normalized := normalizeSymbol(symbol)
		if normalized == "" {
			continue
		}
		hasRequestedSymbol = true
		resolved := resolveCachedHistorySymbolLocked(
			normalized,
			s.symbols,
			s.tickHistory,
		)
		if resolved != "" {
			requested[resolved] = struct{}{}
		}
	}
	ticks := make([]Tick, 0)
	for symbol, history := range s.tickHistory {
		if hasRequestedSymbol {
			if _, ok := requested[symbol]; !ok {
				continue
			}
		}
		for _, tick := range history {
			if tickCursorMS(tick) > sinceMS {
				ticks = append(ticks, tick)
			}
		}
	}
	sort.Slice(ticks, func(i, j int) bool {
		left, right := tickCursorMS(ticks[i]), tickCursorMS(ticks[j])
		if left == right {
			return ticks[i].Symbol < ticks[j].Symbol
		}
		return left < right
	})
	return TickSnapshot{
		Connected: s.connected,
		BridgeURL: s.cfg.BridgeURL,
		Source:    s.source,
		Ticks:     ticks,
		UpdatedAt: s.updatedAt,
		LastError: s.lastErr,
	}
}

// MarketStatuses returns the latest broker-provided session observations. The
// method is cache-only: requesting a symbol may ask the bridge to start
// streaming it, but the HTTP response never blocks waiting for MT5. Until an
// observation arrives, and whenever the bridge is disconnected or an
// observation expires, the state is explicitly unknown.
func (s *Service) MarketStatuses(symbols []string) MarketStatusSnapshot {
	return s.marketStatusSnapshot(symbols, true)
}

func (s *Service) marketStatusesCached(symbols []string) MarketStatusSnapshot {
	return s.marketStatusSnapshot(symbols, false)
}

func (s *Service) marketStatusSnapshot(symbols []string, ensureStream bool) MarketStatusSnapshot {
	requestedAll := len(symbols) == 0
	requested := normalizeSymbols(symbols)
	if ensureStream && len(requested) > 0 {
		s.ensureStreamSymbols(requested)
	}

	s.mu.RLock()
	connected := s.connected
	source := firstNonEmpty(s.marketStatusSource, "mt5-mql5-session")
	updatedAt := s.updatedAt
	lastErr := s.lastErr
	now := time.Now().UTC().Unix()

	if requestedAll {
		requested = make([]string, 0, len(s.marketStatuses))
		for symbol := range s.marketStatuses {
			requested = append(requested, symbol)
		}
		sort.Strings(requested)
	}

	sessions := make([]MarketStatus, 0, len(requested))
	for _, symbol := range requested {
		status, ok := s.marketStatuses[symbol]
		if !ok {
			reason := "status_missing"
			if !connected {
				reason = "bridge_disconnected"
			}
			status = unknownMarketStatus(symbol, reason)
		} else {
			status = marketStatusForSnapshot(status, connected, now)
		}
		if status.Source == "" {
			status.Source = source
		}
		sessions = append(sessions, status)
	}
	s.mu.RUnlock()

	return MarketStatusSnapshot{
		Connected: connected,
		BridgeURL: s.cfg.BridgeURL,
		Source:    source,
		Sessions:  sessions,
		UpdatedAt: updatedAt,
		LastError: lastErr,
	}
}

func tickCursorMS(tick Tick) int64 {
	if tick.ReceivedAt > 0 {
		return tick.ReceivedAt
	}
	if tick.TimeMSC > 0 {
		return tick.TimeMSC
	}
	return tick.Timestamp * 1000
}

func (s *Service) ensureStreamSymbols(symbols []string) {
	s.mu.Lock()
	for _, symbol := range normalizeSymbols(symbols) {
		s.stickyStream[symbol] = struct{}{}
	}
	s.mu.Unlock()
	s.syncStreamSymbols()
}

// syncBrowserStreamSymbols updates the bridge's replaceable on-demand set.
// Sticky consumers such as REST tick snapshots remain included, while browser
// symbols disappear as soon as the last subscriber releases them.
func (s *Service) syncBrowserStreamSymbols() {
	s.syncStreamSymbols()
}

func (s *Service) syncStreamSymbols() {
	// Serialize snapshot construction with the write itself. A stale caller
	// must not overtake a newer subscription update and restore an older set.
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	s.mu.RLock()
	conn := s.conn
	connected := s.connected
	catalog := append([]Symbol(nil), s.symbols...)
	desired := make(map[string]struct{}, len(s.stickyStream))
	for symbol := range s.stickyStream {
		desired[symbol] = struct{}{}
	}
	for _, subscriber := range s.subscribers {
		for _, symbol := range subscriber.symbolSnapshot() {
			desired[symbol] = struct{}{}
		}
	}
	s.mu.RUnlock()

	if !connected || conn == nil || len(catalog) == 0 {
		return
	}

	resolved := make([]string, 0, len(desired))
	seen := make(map[string]struct{}, len(desired))
	available := make(map[string]struct{}, len(catalog))
	for _, item := range catalog {
		available[normalizeSymbol(item.Name)] = struct{}{}
	}
	for symbol := range desired {
		catalogSymbol := resolveCatalogSymbolLocked(symbol, catalog)
		if _, ok := available[catalogSymbol]; !ok {
			continue
		}
		if _, ok := seen[catalogSymbol]; ok {
			continue
		}
		seen[catalogSymbol] = struct{}{}
		resolved = append(resolved, catalogSymbol)
	}
	sort.Strings(resolved)
	streamSetKey := strings.Join(resolved, "\x00")

	s.mu.Lock()
	if s.conn != conn || !s.connected {
		s.mu.Unlock()
		return
	}
	if s.streamSetSent && s.lastStreamSet == streamSetKey {
		s.mu.Unlock()
		return
	}
	s.streamSetSent = true
	s.lastStreamSet = streamSetKey
	s.mu.Unlock()

	payload := map[string]any{
		"type":    "stream.set",
		"symbols": resolved,
	}
	if err := s.writeBridgeLocked(conn, payload); err != nil {
		s.mu.Lock()
		if s.conn == conn && s.lastStreamSet == streamSetKey {
			s.streamSetSent = false
		}
		s.mu.Unlock()
		log.Warn().Err(err).Strs("symbols", resolved).Msg("set MT5 stream symbols")
	}
}

// bridgeWriteWait bounds one write to the MT5 bridge. The bridge is a local
// Python process, but local is not the same as responsive: if it stops reading,
// an unbounded write blocks the caller forever. That caller is sometimes the
// path that also decides whether a browser subscriber must be closed, so an
// unbounded write here would stall delivery to every other subscriber behind
// one stuck socket.
const bridgeWriteWait = 10 * time.Second

// writeBridge serialises a JSON write to the bridge under writeMu with a
// deadline attached. Callers that already hold writeMu must use
// writeBridgeLocked instead: sync.Mutex is not reentrant, so taking it twice
// deadlocks the caller against itself.
func (s *Service) writeBridge(conn *websocket.Conn, payload any) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	return s.writeBridgeLocked(conn, payload)
}

// writeBridgeLocked is the body of writeBridge for callers already holding
// writeMu. It exists so a caller that must hold the lock across several steps
// (syncStreamSymbols builds and compares state under it) can still write with a
// deadline instead of falling back to an unbounded WriteJSON.
func (s *Service) writeBridgeLocked(conn *websocket.Conn, payload any) error {
	// The deadline is absolute, so a value left over from a previous write would
	// make this one fail instantly. Set it on every call, not once per connection.
	if err := conn.SetWriteDeadline(time.Now().Add(bridgeWriteWait)); err != nil {
		return err
	}
	return conn.WriteJSON(payload)
}

