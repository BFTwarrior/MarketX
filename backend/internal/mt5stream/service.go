package mt5stream

import (
	"context"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"
)

const (
	defaultReconnectMin = time.Second
	defaultReconnectMax = 30 * time.Second

	// Cold MT5 symbols can spend several seconds downloading recent history
	// after the first copy_rates_from request. Keep the WebSocket request budget
	// above the Python retry window so the first chart load does not return an
	// empty history while the terminal is still warming the cache.
	defaultHistoryRequestTimeout = 60 * time.Second
	defaultHistoryHTTPTimeout    = 70 * time.Second
	defaultHistoryConcurrency    = 1
	maxRetainedTicksPerSymbol    = 4096
	maxHistoryPagesPerKey        = 256
)
// Config controls the backend API's connection to the local Python MT5 bridge.
type Config struct {
	Enabled        bool
	BridgeURL      string
	DialTimeout    time.Duration
	ReadLimitBytes int64
	ReconnectMin   time.Duration
	ReconnectMax   time.Duration
}

// Service owns one reconnecting WebSocket client and an in-memory copy of the
// latest symbol catalog. It is read-mostly: HTTP handlers should only call
// Snapshot(), never touch the socket directly.
type Service struct {
	cfg Config

	mu                 sync.RWMutex
	connected          bool
	source             string
	marketStatusSource string
	count              int
	streamSymbols      []string
	symbols            []Symbol
	ticks              map[string]Tick
	tickHistory        map[string][]Tick
	marketStatuses     map[string]MarketStatus
	history            map[string][]Candle
	historyPages       map[string]map[int64]historyPageCoverage
	backgroundRefresh  map[string]*backgroundHistoryRefresh
	conn               *websocket.Conn
	writeMu            sync.Mutex
	pendingHistory     map[string]chan HistoryMessage
	historyFlights     map[string]*historyFlight
	historySlots       chan struct{}
	stickyStream       map[string]struct{}
	streamSetSent      bool
	lastStreamSet      string
	subscribers        map[uint64]*TickSubscriber
	nextSubscriber     uint64
	updatedAt          time.Time
	lastErr            string
	startOnce          sync.Once
	reconnectMin       time.Duration
	reconnectMax       time.Duration
	readLimitBytes     int64
}

type historyFlight struct {
	done    chan struct{}
	msg     HistoryMessage
	err     error
	cancel  context.CancelFunc
	waiters int
}

// backgroundHistoryRefresh tracks the non-blocking revalidation started after
// serving a stale first paint. An explicit browser refresh has stronger
// freshness semantics and cancels this best-effort request before starting its
// own read-through, even when the two requests use different limits.
type backgroundHistoryRefresh struct {
	cancel context.CancelFunc
}

// historyPageCoverage records that a specific strict-before cursor was loaded
// from MT5. The merged candle cache can contain disjoint windows after Go-to;
// candle timestamps alone therefore cannot prove that an arbitrary cursor is
// covered safely.
type historyPageCoverage struct {
	Limit     int
	HasMore   *bool
	FirstTime int64
	LastTime  int64
}

func NewService(cfg Config) *Service {
	reconnectMin := cfg.ReconnectMin
	if reconnectMin <= 0 {
		reconnectMin = defaultReconnectMin
	}
	reconnectMax := cfg.ReconnectMax
	if reconnectMax <= 0 {
		reconnectMax = defaultReconnectMax
	}
	readLimit := cfg.ReadLimitBytes
	if readLimit <= 0 {
		readLimit = 8 * 1024 * 1024
	}
	return &Service{
		cfg:                cfg,
		reconnectMin:       reconnectMin,
		reconnectMax:       reconnectMax,
		readLimitBytes:     readLimit,
		source:             "mt5",
		marketStatusSource: "mt5-mql5-session",
		ticks:              make(map[string]Tick),
		tickHistory:        make(map[string][]Tick),
		marketStatuses:     make(map[string]MarketStatus),
		history:            make(map[string][]Candle),
		historyPages:       make(map[string]map[int64]historyPageCoverage),
		backgroundRefresh:  make(map[string]*backgroundHistoryRefresh),
		pendingHistory:     make(map[string]chan HistoryMessage),
		historyFlights:     make(map[string]*historyFlight),
		historySlots:       make(chan struct{}, defaultHistoryConcurrency),
		stickyStream:       make(map[string]struct{}),
		subscribers:        make(map[uint64]*TickSubscriber),
	}
}

func (s *Service) Start(ctx context.Context) {
	if !s.cfg.Enabled {
		s.setError("MT5 stream API disabled")
		return
	}
	if s.cfg.BridgeURL == "" {
		s.setError("MT5 bridge URL is empty")
		return
	}
	s.startOnce.Do(func() {
		go s.run(ctx)
	})
}

func (s *Service) setConnected() {
	s.mu.Lock()
	s.connected = true
	s.lastErr = ""
	log.Info().Str("bridge", s.cfg.BridgeURL).Msg("connected to MT5 bridge")
	s.mu.Unlock()
	s.broadcastStreamStatus("")
}

func (s *Service) setConn(conn *websocket.Conn) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.conn = conn
	s.streamSetSent = false
	s.lastStreamSet = ""
}

func (s *Service) clearConn(conn *websocket.Conn) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.conn == conn {
		s.conn = nil
		s.streamSetSent = false
		s.lastStreamSet = ""
	}
	for id, pending := range s.pendingHistory {
		delete(s.pendingHistory, id)
		close(pending)
	}
}

func (s *Service) setDisconnected(message string) {
	s.mu.Lock()
	s.connected = false
	s.lastErr = message
	s.marketStatuses = make(map[string]MarketStatus)
	s.updatedAt = time.Now().UTC()
	log.Warn().Str("bridge", s.cfg.BridgeURL).Msg(message)
	s.mu.Unlock()
	s.broadcastStreamStatus(message)
	s.broadcastUnknownMarketStatuses()
}

func (s *Service) setError(message string) {
	s.mu.Lock()
	s.connected = false
	s.lastErr = message
	s.marketStatuses = make(map[string]MarketStatus)
	s.updatedAt = time.Now().UTC()
	s.mu.Unlock()
	s.broadcastStreamStatus(message)
	s.broadcastUnknownMarketStatuses()
}

func (s *Service) nextBackoff(current time.Duration) time.Duration {
	next := current * 2
	if next > s.reconnectMax {
		return s.reconnectMax
	}
	return next
}

func sleepContext(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return true
	case <-ctx.Done():
		return false
	}
}
