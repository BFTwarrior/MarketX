package mt5stream

import (
	"context"
	"errors"
	"net"
	"sync"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gorilla/websocket"
)

// overflowSource is a SymbolSource that hands out one real TickSubscriber so a
// test can drive the socket it backs.
type overflowSource struct {
	snapshot Snapshot
	sub      *TickSubscriber
}

func (s *overflowSource) Snapshot() Snapshot { return s.snapshot }
func (s *overflowSource) Ticks(_ []string) TickSnapshot {
	return TickSnapshot{Connected: true, Source: "mt5"}
}
func (s *overflowSource) History(context.Context, string, string, int, int64, bool) HistorySnapshot {
	return HistorySnapshot{Connected: true, Source: "mt5"}
}
func (s *overflowSource) HistoryAround(context.Context, string, string, int, int64) HistorySnapshot {
	return HistorySnapshot{Connected: true, Source: "mt5"}
}
func (s *overflowSource) MarketStatuses(_ []string) MarketStatusSnapshot {
	return MarketStatusSnapshot{Connected: true, Source: "mt5"}
}
func (s *overflowSource) RegisterTickSubscriber() *TickSubscriber { return s.sub }

// TestOverflowCloseEndsAnOpenSocket is the end-to-end form of the P2 defect,
// split into two deterministic halves.
//
// The original bug: Close() only stopped delivery, it never touched the socket,
// so the browser saw a stream go silent and never reconnected. Proving the fix
// needs (a) an overflow that really happened and (b) a real socket that really
// ends.
//
// Driving both through one live connection does not work, and the reason is
// worth recording: the handler's writer goroutine drains the control queue as
// fast as the test fills it, so "fill the queue while the client stops reading"
// does NOT overflow - the queue empties into the kernel socket buffer. Measured:
// a version built that way failed roughly 1 run in 40 with "control-queue
// overflow did not close the subscriber", and the split below is the fix.
//
// So the halves are separated: the overflow is forced on a subscriber with no
// writer attached (deterministic), and the socket half is verified over a real
// TCP connection.
func TestOverflowCloseEndsAnOpenSocket(t *testing.T) {
	service := NewService(Config{})
	sub := service.RegisterTickSubscriber()

	// The hook stands in for the handler's socket teardown. Nothing drains this
	// subscriber's control queue, so the overflow is certain.
	socketClosed := make(chan struct{})
	var once sync.Once
	sub.BindTransport(func() { once.Do(func() { close(socketClosed) }) })

	for index := 0; index < controlStreamBuffer+2; index++ {
		sub.enqueue(TickStreamMessage{Type: "market_status", Source: "mt5"})
	}

	select {
	case <-sub.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("control-queue overflow did not close the subscriber")
	}
	select {
	case <-socketClosed:
	case <-time.After(5 * time.Second):
		t.Fatal("subscriber closed but its transport teardown never ran; the browser would never reconnect")
	}
}

// TestHandlerClosesSocketWhenSubscriberCloses covers the socket half over a real
// TCP connection: the handler binds its connection teardown to the subscriber, so
// closing the subscriber must end the peer's connection.
//
// It closes the subscriber directly instead of overflowing it, because the
// writer drains the queue too fast for an overflow to be reliable - that half is
// covered deterministically above. What this test proves is the wiring from
// subscriber close to a real disconnect.
func TestHandlerClosesSocketWhenSubscriberCloses(t *testing.T) {
	service := NewService(Config{})
	sub := service.RegisterTickSubscriber()

	source := &overflowSource{
		snapshot: Snapshot{Connected: true, Source: "mt5", Count: 1, Symbols: []Symbol{{Name: "BTCUSDT"}}},
		sub:      sub,
	}
	app := fiber.New()
	NewHandler(source).Register(app.Group("/api/v1"))

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	serveErr := make(chan error, 1)
	go func() { serveErr <- app.Listener(ln) }()
	defer func() {
		_ = app.Shutdown()
		<-serveErr
	}()

	dialer := websocket.Dialer{HandshakeTimeout: 5 * time.Second}
	client, _, err := dialer.Dial("ws://"+ln.Addr().String()+"/api/v1/mt5/stream", nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer client.Close()

	// Registration queued a status message, so a successful read proves the handler
	// is past BindTransport and actively writing.
	if _, _, err := client.ReadMessage(); err != nil {
		t.Fatalf("read initial message: %v", err)
	}

	// Close the subscriber the way an overflow would.
	sub.Close()

	// The peer must see the connection end. A silent-but-open socket leaves this
	// read blocked until the deadline, which is the original defect, so a timeout
	// is a failure rather than a pass.
	_ = client.SetReadDeadline(time.Now().Add(5 * time.Second))
	for {
		if _, _, err := client.ReadMessage(); err != nil {
			var netErr net.Error
			if errors.As(err, &netErr) && netErr.Timeout() {
				t.Fatal("subscriber closed but the socket stayed open; the browser would never reconnect")
			}
			return
		}
	}
}