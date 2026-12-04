package mt5stream

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/contrib/v3/websocket"
	"github.com/gofiber/fiber/v3"
)

// browserLiveness is the timing budget for one browser WebSocket connection.
//
// Without a budget, a browser that vanishes without a TCP FIN — a laptop lid
// closed, a tunnel dropped, a crashed tab — leaves the read loop blocked
// forever. The subscriber then stays registered, keeps receiving every tick, and
// its outbound queue grows against a socket nobody reads: a goroutine and memory
// leak per abandoned tab.
//
// The numbers follow the usual gorilla/websocket recipe: the peer is given
// pongWait to answer a ping, and pings are sent at 90% of that interval so a
// single missed ping is not fatal.
//
// This is a per-handler value rather than a set of package constants so a test
// can shrink the budget to milliseconds and watch the timeout end a real
// connection. A 60-second constant can only be checked by reading the source,
// which is the kind of evidence-free guard this package tries to avoid. It is
// also what keeps that test race-free: a package-level variable would be read by
// every handler goroutine while the test writes it, and -race would rightly
// complain. The struct is set once when the handler is built and only read
// afterwards.
type browserLiveness struct {
	pongWait   time.Duration
	pingPeriod time.Duration
	writeWait  time.Duration
	readLimit  int64
}

// defaultBrowserLiveness is what production ships. The ping period is derived
// rather than written out so the 90% relationship stays visible.
var defaultBrowserLiveness = browserLiveness{
	pongWait:   60 * time.Second,
	pingPeriod: (60 * time.Second * 9) / 10,
	writeWait:  10 * time.Second,
	readLimit:  1 << 20,
}

type SymbolSource interface {
	Snapshot() Snapshot
	Ticks(symbols []string) TickSnapshot
	History(ctx context.Context, symbol, timeframe string, limit int, before int64, refresh bool) HistorySnapshot
}

type HistoryAroundSource interface {
	HistoryAround(ctx context.Context, symbol, timeframe string, limit int, requestedTime int64) HistorySnapshot
}

type TickStreamSource interface {
	RegisterTickSubscriber() *TickSubscriber
}

type TickHistorySource interface {
	TicksSince(symbols []string, sinceMS int64) TickSnapshot
}

type MarketStatusSource interface {
	MarketStatuses(symbols []string) MarketStatusSnapshot
}

type Handler struct {
	source   SymbolSource
	liveness browserLiveness
}

func NewHandler(source SymbolSource) *Handler {
	return &Handler{source: source, liveness: defaultBrowserLiveness}
}

// withLiveness returns a copy of the handler using a different timing budget.
// Tests use it to run the same production code path with millisecond timeouts;
// the value is copied so two handlers can never share a mutated budget.
func (h *Handler) withLiveness(liveness browserLiveness) *Handler {
	clone := *h
	clone.liveness = liveness
	return &clone
}

func (h *Handler) Register(router fiber.Router) {
	g := router.Group("/mt5")
	g.Get("/symbols", h.symbols)
	g.Get("/ticks", h.ticks)
	g.Get("/market-status", h.marketStatus)
	g.Get("/history/around", h.historyAround)
	g.Get("/history", h.history)
	g.Use("/stream", func(c fiber.Ctx) error {
		if websocket.IsWebSocketUpgrade(c) {
			return c.Next()
		}
		return fiber.ErrUpgradeRequired
	})
	g.Get("/stream", websocket.New(h.stream))
}

func (h *Handler) historyAround(c fiber.Ctx) error {
	symbol := normalizeSymbol(c.Query("symbol"))
	timeframe := c.Query("timeframe", "15m")
	limit := parseIntQuery(c.Query("limit"), 600)
	requestedTime := parseInt64Query(c.Query("time"), 0)

	if h == nil || h.source == nil {
		return c.JSON(HistorySnapshot{
			Connected:     false,
			Source:        "mt5",
			Symbol:        symbol,
			Timeframe:     timeframe,
			Candles:       []Candle{},
			RequestedTime: requestedTime,
			LastError:     "MT5 history-around service is not configured",
		})
	}
	source, ok := h.source.(HistoryAroundSource)
	if !ok {
		return c.JSON(HistorySnapshot{
			Connected:     false,
			Source:        "mt5",
			Symbol:        symbol,
			Timeframe:     timeframe,
			Candles:       []Candle{},
			RequestedTime: requestedTime,
			LastError:     "MT5 history-around service is not configured",
		})
	}

	ctx, cancel := context.WithTimeout(c.Context(), defaultHistoryHTTPTimeout)
	defer cancel()
	snapshot := source.HistoryAround(ctx, symbol, timeframe, limit, requestedTime)
	if snapshot.Candles == nil {
		snapshot.Candles = []Candle{}
	}
	return c.JSON(snapshot)
}

func (h *Handler) symbols(c fiber.Ctx) error {
	if h == nil || h.source == nil {
		return c.JSON(Snapshot{
			Connected: false,
			Source:    "mt5",
			Symbols:   []Symbol{},
			LastError: "MT5 stream service is not configured",
		})
	}
	snapshot := h.source.Snapshot()
	if snapshot.Symbols == nil {
		snapshot.Symbols = []Symbol{}
	}
	if snapshot.StreamSymbols == nil {
		snapshot.StreamSymbols = []string{}
	}
	return c.JSON(snapshot)
}

func (h *Handler) ticks(c fiber.Ctx) error {
	if h == nil || h.source == nil {
		return c.JSON(TickSnapshot{
			Connected: false,
			Source:    "mt5",
			Ticks:     []Tick{},
			LastError: "MT5 stream service is not configured",
		})
	}
	symbols := parseSymbolsQuery(c.Query("symbols"))
	since := parseInt64Query(c.Query("since"), 0)
	snapshot := h.source.Ticks(symbols)
	if since > 0 {
		if historySource, ok := h.source.(TickHistorySource); ok {
			snapshot = historySource.TicksSince(symbols, since)
		}
	}
	if snapshot.Ticks == nil {
		snapshot.Ticks = []Tick{}
	}
	return c.JSON(snapshot)
}

func (h *Handler) marketStatus(c fiber.Ctx) error {
	symbols := parseSymbolsQuery(c.Query("symbols"))
	if h == nil || h.source == nil {
		return c.JSON(unavailableMarketStatusSnapshot(
			symbols,
			"MT5 market-status service is not configured",
		))
	}
	source, ok := h.source.(MarketStatusSource)
	if !ok {
		return c.JSON(unavailableMarketStatusSnapshot(
			symbols,
			"MT5 market-status service is not configured",
		))
	}

	snapshot := source.MarketStatuses(symbols)
	if snapshot.Sessions == nil {
		snapshot.Sessions = []MarketStatus{}
	}
	return c.JSON(snapshot)
}

func unavailableMarketStatusSnapshot(symbols []string, message string) MarketStatusSnapshot {
	normalized := normalizeSymbols(symbols)
	sessions := make([]MarketStatus, 0, len(normalized))
	for _, symbol := range normalized {
		sessions = append(sessions, unknownMarketStatus(symbol, "service_unavailable"))
	}
	return MarketStatusSnapshot{
		Connected: false,
		Source:    "mt5",
		Sessions:  sessions,
		LastError: message,
	}
}

func (h *Handler) history(c fiber.Ctx) error {
	if h == nil || h.source == nil {
		return c.JSON(HistorySnapshot{
			Connected: false,
			Source:    "mt5",
			Candles:   []Candle{},
			LastError: "MT5 stream service is not configured",
		})
	}
	symbol := normalizeSymbol(c.Query("symbol"))
	timeframe := c.Query("timeframe", "15m")
	limit := parseIntQuery(c.Query("limit"), 1500)
	before := parseInt64Query(c.Query("before"), 0)
	refresh := parseBoolQuery(c.Query("refresh"))

	ctx, cancel := context.WithTimeout(c.Context(), defaultHistoryHTTPTimeout)
	defer cancel()

	snapshot := h.source.History(ctx, symbol, timeframe, limit, before, refresh)
	if snapshot.Candles == nil {
		snapshot.Candles = []Candle{}
	}
	return c.JSON(snapshot)
}

type tickStreamClientMessage struct {
	Type    string   `json:"type"`
	Symbols []string `json:"symbols"`
}

// configureLiveness arms the socket's liveness machinery: the read limit, the
// pong deadline, and the handlers that refresh it.
//
// budget is passed in rather than read from h.liveness so the caller takes one
// snapshot for the whole connection. A budget that changed under a live socket
// would make the deadline and the ping cadence disagree with each other.
func configureLiveness(c *websocket.Conn, budget browserLiveness) {
	c.SetReadLimit(budget.readLimit)
	_ = c.SetReadDeadline(time.Now().Add(budget.pongWait))
	// Any frame from the peer, including the pong that answers our ping, proves
	// the browser is still there. Without this reset the deadline would fire
	// after pongWait even on a perfectly healthy connection.
	c.SetPongHandler(func(string) error {
		return c.SetReadDeadline(time.Now().Add(budget.pongWait))
	})
	// The client's own {"type":"ping"} messages are answers too: they travel the
	// same path as pongs and must keep the connection alive.
	c.SetPingHandler(func(appData string) error {
		_ = c.SetReadDeadline(time.Now().Add(budget.pongWait))
		return c.WriteControl(
			websocket.PongMessage,
			[]byte(appData),
			time.Now().Add(budget.writeWait),
		)
	})
}

// startWriter drains the subscriber and writes each message to the socket.
// Receive prefers control-plane messages, so a snapshot queued while the client
// was slow is written before any further tick.
//
// The returned channel is closed when the goroutine exits.
func startWriter(c *websocket.Conn, subscriber *TickSubscriber, budget browserLiveness) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			message, ok := subscriber.Receive()
			if !ok {
				return
			}
			_ = c.SetWriteDeadline(time.Now().Add(budget.writeWait))
			if err := c.WriteJSON(message); err != nil {
				// A failed write means this socket can no longer deliver, so the
				// subscriber must not keep buffering state for it. Close tears the
				// connection down, which also unblocks the read loop; without that
				// the handler would sit in ReadJSON until the pong deadline.
				subscriber.Close()
				return
			}
		}
	}()
	return done
}

// startPinger sends protocol pings on a ticker and stops when the subscriber
// closes.
//
// The websocket package allows one concurrent writer for the data methods
// (WriteJSON, SetWriteDeadline) but documents WriteControl as safe alongside
// everything else. That safety comes from the library, not from this code: both
// paths take the connection's internal write lock and set the net.Conn deadline
// while holding it, so the ping's deadline cannot overwrite the data writer's.
// No application-level lock is needed or wanted here - adding one would
// serialise pings behind a stalled data write.
//
// The ping's own deadline is what makes a half-dead socket fail fast instead of
// blocking forever.
//
// The returned channel is closed when the goroutine exits.
func startPinger(c *websocket.Conn, subscriber *TickSubscriber, budget browserLiveness) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(budget.pingPeriod)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				if err := c.WriteControl(
					websocket.PingMessage,
					nil,
					time.Now().Add(budget.writeWait),
				); err != nil {
					// Same reasoning as the writer: a ping that cannot be written
					// means the peer is unreachable, so end the connection rather
					// than letting the handler keep a socket nobody can use.
					subscriber.Close()
					return
				}
			case <-subscriber.Done():
				return
			}
		}
	}()
	return done
}

// readLoop applies client frames until the socket fails. Every path that ends it
// leaves the caller to run teardown.
func readLoop(c *websocket.Conn, subscriber *TickSubscriber, budget browserLiveness) {
	for {
		var message tickStreamClientMessage
		if err := c.ReadJSON(&message); err != nil {
			return
		}
		switch strings.ToLower(strings.TrimSpace(message.Type)) {
		case "unsubscribe":
			subscriber.Unsubscribe(message.Symbols)
		case "set", "set_symbols", "replace":
			subscriber.SetSymbols(message.Symbols)
		case "ping":
			// Application-level ping. This is NOT the protocol control frame the
			// SetPingHandler above answers - that one never reaches this switch.
			// A JSON ping arrives as a data frame, so the read deadline is only
			// refreshed by the frame arriving at all, not by anything here. Treat
			// it as a liveness signal explicitly rather than relying on that:
			// relying on it would tie connection health to a detail of how the
			// deadline is refreshed elsewhere.
			_ = c.SetReadDeadline(time.Now().Add(budget.pongWait))
			// This branch exists so a client ping does not fall through to the
			// default subscribe case.
		default:
			subscriber.Subscribe(message.Symbols)
		}
	}
}

func (h *Handler) stream(c *websocket.Conn) {
	if h == nil || h.source == nil {
		_ = c.WriteJSON(TickStreamMessage{
			Type:      "error",
			Connected: false,
			Source:    "mt5",
			LastError: "MT5 stream service is not configured",
		})
		return
	}
	source, ok := h.source.(TickStreamSource)
	if !ok {
		_ = c.WriteJSON(TickStreamMessage{
			Type:      "error",
			Connected: false,
			Source:    "mt5",
			LastError: "MT5 stream service does not support browser streaming",
		})
		return
	}

	subscriber := source.RegisterTickSubscriber()
	defer subscriber.Close()

	// A queue overflow kills the subscriber from the broadcast path, which runs on
	// the bridge reader goroutine and cannot wait for this handler. Binding the
	// socket teardown here is what turns that decision into a real disconnect:
	// closing the connection makes the blocked ReadJSON below return, the read
	// loop exits, and the browser reconnects and re-subscribes for a fresh
	// snapshot. Close is idempotent, so the deferred call above stays as the
	// normal-exit path.
	subscriber.BindTransport(func() { _ = c.Close() })

	// One snapshot for the whole connection: the budget must not change under a
	// live socket, and reading the fields once keeps every use site consistent.
	budget := h.liveness
	configureLiveness(c, budget)

	writerDone := startWriter(c, subscriber, budget)
	pingDone := startPinger(c, subscriber, budget)

	readLoop(c, subscriber, budget)

	// Closing the subscriber signals both goroutines, then we wait for both so a
	// returning handler never leaves a writer or pinger behind.
	//
	// The socket is closed here unconditionally rather than relying on the
	// subscriber's Close: that call is a no-op if the subscriber was already
	// closed from the broadcast path, and the library does not close the
	// connection when this handler returns (it only recycles its own wrapper).
	// Leaving it to subscriber.Close would leak an open socket whenever the
	// subscriber had already been closed by an overflow.
	subscriber.Close()
	_ = c.Close()
	<-writerDone
	<-pingDone
}

func parseSymbolsQuery(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	symbols := make([]string, 0, len(parts))
	for _, part := range parts {
		symbol := normalizeSymbol(part)
		if symbol != "" {
			symbols = append(symbols, symbol)
		}
	}
	return symbols
}

func parseIntQuery(raw string, fallback int) int {
	if strings.TrimSpace(raw) == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return value
}

func parseInt64Query(raw string, fallback int64) int64 {
	if strings.TrimSpace(raw) == "" {
		return fallback
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return fallback
	}
	return value
}

func parseBoolQuery(raw string) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "1", "true", "yes", "y", "on":
		return true
	default:
		return false
	}
}
