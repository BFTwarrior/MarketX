package mt5stream

import (
	"encoding/json"
	"net"
	"os"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gorilla/websocket"
)

// TestRACE007AcceptanceSnapshotSurvivesSlowClient is the real-machine acceptance
// for RACE-007: a state message queued while the client cannot keep up must not
// be evicted by the ticks that arrive behind it.
//
// # Why the first version of this test proved nothing
//
// The original version subscribed, slept 100ms, then pushed ticks. That is a
// timing gamble: the writer goroutine had 100ms to pull the snapshot off the
// queue and write it into the socket. Once the bytes are in the kernel buffer,
// no amount of later queue pressure can remove them, so the test passed even
// with the queue split reverted. It was measured, not assumed:
//
//	MUTATION: carriesInitialState() -> false   (exactly the pre-split behaviour)
//	--- PASS: TestRACE007AcceptanceSnapshotSurvivesSlowClient
//
// A green light under the mutation means zero discriminating power. The
// independent review rejected the round on this, correctly.
//
// # How this version fences the failure window
//
// The queue only accumulates while the writer is blocked on the socket. So the
// test first *proves* the writer is blocked, and only then produces the state
// message:
//
//  1. Subscribe over a real socket, then never read again.
//  2. Flood ticks until the droppable queue is at capacity and stay there. A
//     full, non-draining queue for several consecutive samples is the proof that
//     the writer is parked in WriteJSON rather than draining.
//  3. With the writer parked, send a second subscribe. Its snapshot is enqueued
//     while nothing can consume it - this is the exact moment the defect needs.
//  4. Flood another 2x the queue capacity of ticks for the new symbol.
//
// Under the pre-split single drop-oldest queue, step 4 evicts the snapshot from
// step 3 and the client never sees it. Under the split it sits in the
// non-evicting control queue and is the first thing written once the client
// drains.
//
// The snapshot used as the probe is produced by "set" rather than by the initial
// subscribe, because the initial one is written at a moment when the socket is
// still empty. The enqueue path and the queue-decision point are identical
// (enqueue -> carriesInitialState), which is what this test is about. The
// comment states that rather than implying it is the very first message.
//
// Guarded by an environment variable because it fills a socket buffer and takes
// a few seconds.
//
//	MT5STREAM_RACE007_ACCEPT=1 go test ./internal/mt5stream/ -run TestRACE007Acceptance -v
func TestRACE007AcceptanceSnapshotSurvivesSlowClient(t *testing.T) {
	if os.Getenv("MT5STREAM_RACE007_ACCEPT") == "" {
		t.Skip("set MT5STREAM_RACE007_ACCEPT=1 to run the slow-client acceptance")
	}

	service := NewService(Config{})
	app := fiber.New()
	NewHandler(service).Register(app.Group("/api/v1"))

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

	sub := waitForSoleSubscriber(t, service)

	// Step 1: subscribe to a warming symbol, then stop reading for good. The
	// subscriber and the handler both stay alive; only the consumer stalls.
	if err := client.WriteJSON(tickStreamClientMessage{Type: "set", Symbols: []string{"BTCUSDT"}}); err != nil {
		t.Fatalf("warm-up subscribe: %v", err)
	}

	// Step 2: push ticks until the droppable queue is pinned at capacity. A full
	// queue that stays full across samples is the observable proof that the writer
	// goroutine is blocked in WriteJSON, not draining behind us.
	pushTicks := func(symbol string, count int) {
		t.Helper()
		for i := 0; i < count; i++ {
			service.applyTick(Tick{
				Symbol: symbol,
				Bid:    float64(60000 + i%100),
				Ask:    float64(60001 + i%100),
			})
		}
	}

	// Keep pushing until the queue is pinned. A fixed burst is not enough: the
	// writer drains into the socket at its own pace until the kernel buffer fills,
	// so the number of ticks needed is a property of the OS socket buffer, not of
	// this code. Measured on this machine it takes a few thousand; the loop bounds
	// it by wall time instead of guessing a count.
	if !floodUntilParked(sub, 10*time.Second) {
		t.Fatalf("writer never parked: data queue reached %d/%d, so the failure window cannot be fenced",
			len(sub.send), tickStreamBuffer)
	}

	// Step 3: with the writer parked, subscribe to the marker symbol. This queues
	// a snapshot that nothing can consume until the client drains - the exact
	// condition the defect needed.
	const markerSymbol = "ETHUSDT"
	if err := client.WriteJSON(tickStreamClientMessage{Type: "set", Symbols: []string{markerSymbol}}); err != nil {
		t.Fatalf("marker subscribe: %v", err)
	}

	// The handler applies the subscribe on its read loop, so wait until the
	// subscriber actually carries the marker before flooding. Without this the
	// flood could land before the snapshot is enqueued and the test would be
	// silent about it.
	if !waitForSymbol(sub, markerSymbol, 5*time.Second) {
		t.Fatalf("subscribe was never applied: subscriber symbols = %v", sub.symbolSnapshot())
	}
	// The snapshot must now be sitting in the control queue because the writer is
	// still parked. If it is not, this test is not exercising the defect.
	if !waitForControlDepth(sub, 1, 2*time.Second) {
		t.Fatalf("snapshot was not held in the control queue while the writer was parked; "+
			"control depth = %d, data depth = %d", len(sub.control), len(sub.send))
	}

	// Step 4: the burst that evicts the snapshot under a single shared queue.
	pushTicks(markerSymbol, tickStreamBuffer*2)

	// Record the queue depths at the moment of maximum pressure. Under the split
	// the marker stays in control; under one shared drop-oldest queue it would be
	// gone from `send` and `control` would never have been used at all.
	t.Logf("at peak pressure: control depth = %d, data depth = %d", len(sub.control), len(sub.send))

	// Now drain the socket. Unblocking the writer must deliver the marker snapshot
	// as the first state message; the ticks behind it are irrelevant.
	_ = client.SetReadDeadline(time.Now().Add(15 * time.Second))
	deadline := time.Now().Add(15 * time.Second)
	for {
		_, payload, err := client.ReadMessage()
		if err != nil {
			t.Fatalf("stream ended before the marker snapshot arrived: %v", err)
		}
		var message TickStreamMessage
		if err := json.Unmarshal(payload, &message); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if message.Type == "snapshot" && containsSymbol(message.Symbols, markerSymbol) {
			t.Logf("marker snapshot delivered: symbols=%v ticks=%d", message.Symbols, len(message.Ticks))
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("marker snapshot never arrived; the queued state was evicted")
		}
	}
}

// floodUntilParked pushes ticks until the droppable queue is at capacity and
// stays there across several consecutive samples. A full, non-draining queue is
// the observable proof that the writer goroutine is blocked inside WriteJSON
// instead of emptying the queue behind the test's back.
//
// It returns false on timeout, which a caller must treat as a test failure: with
// the writer still draining, a snapshot dropped into the queue would be written
// out immediately and the real failure window would never be exercised.
func floodUntilParked(subscriber *TickSubscriber, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	stable := 0
	seed := 0
	for time.Now().Before(deadline) {
		// Push a batch between samples: one tick per sample would never outrun the
		// writer.
		for i := 0; i < 256; i++ {
			seed++
			service := subscriber.service
			service.applyTick(Tick{
				Symbol: "BTCUSDT",
				Bid:    float64(60000 + seed%100),
				Ask:    float64(60001 + seed%100),
			})
		}
		if len(subscriber.send) >= tickStreamBuffer {
			stable++
			if stable >= 3 {
				return true
			}
		} else {
			stable = 0
		}
		time.Sleep(20 * time.Millisecond)
	}
	return false
}

// waitForControlDepth waits until the control queue holds at least want messages.
func waitForControlDepth(subscriber *TickSubscriber, want int, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if len(subscriber.control) >= want {
			return true
		}
		time.Sleep(5 * time.Millisecond)
	}
	return false
}

// waitForSymbol waits until the subscriber's filter contains the symbol, i.e.
// the handler's read loop has applied the subscribe.
func waitForSymbol(subscriber *TickSubscriber, symbol string, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if subscriber.matches(symbol) {
			return true
		}
		time.Sleep(5 * time.Millisecond)
	}
	return false
}

func containsSymbol(symbols []string, want string) bool {
	for _, symbol := range symbols {
		if symbol == want {
			return true
		}
	}
	return false
}

// waitForSoleSubscriber blocks until the handler has registered exactly one
// subscriber and returns it. The test needs the concrete subscriber to read queue
// depths; the production API deliberately does not expose them.
func waitForSoleSubscriber(t *testing.T, service *Service) *TickSubscriber {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		service.mu.RLock()
		var found *TickSubscriber
		count := 0
		for _, sub := range service.subscribers {
			found = sub
			count++
		}
		service.mu.RUnlock()
		if count == 1 {
			return found
		}
		if time.Now().After(deadline) {
			t.Fatalf("expected exactly 1 subscriber, found %d", count)
		}
		time.Sleep(5 * time.Millisecond)
	}
}