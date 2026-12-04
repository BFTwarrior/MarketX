package mt5stream

import (
	"errors"
	"net"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gorilla/websocket"
)

// RACE-006 was "the browser websocket has no read/write deadline and no
// ping/pong, so a tab that dies without a TCP FIN leaks a goroutine and a
// subscriber entry forever".
//
// This file used to guard that with a source-structure assertion: it read
// handler.go and checked that SetReadDeadline, SetPongHandler and friends
// appeared in the text. That is not evidence. It stays green if the calls are
// present but ineffective - a deadline set once and never refreshed, a ping
// goroutine that exits immediately, a pong handler that resets nothing. The
// first version of this file even said so in a comment and then shipped anyway.
//
// The budget is now a per-handler value (see browserLiveness in handler.go), so
// the same production code path runs here with millisecond timings and the
// behaviour is observed instead of inferred.

// startLivenessServer brings up a real listener whose handler uses the given
// budget. It returns the dial URL, the service, and a shutdown func.
func startLivenessServer(t *testing.T, liveness browserLiveness) (string, *Service, func()) {
	t.Helper()

	service := NewService(Config{})
	app := fiber.New()
	NewHandler(service).withLiveness(liveness).Register(app.Group("/api/v1"))

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	serveErr := make(chan error, 1)
	go func() { serveErr <- app.Listener(ln) }()

	stop := func() {
		_ = app.Shutdown()
		<-serveErr
	}
	return "ws://" + ln.Addr().String() + "/api/v1/mt5/stream", service, stop
}

// dialStream connects and reads the registration status message, which proves
// the handler got past BindTransport and is actively writing. Reading it matters:
// by then the liveness deadline is already armed.
func dialStream(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	dialer := websocket.Dialer{HandshakeTimeout: 5 * time.Second}
	client, _, err := dialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	_ = client.SetReadDeadline(time.Now().Add(5 * time.Second))
	if _, _, err := client.ReadMessage(); err != nil {
		_ = client.Close()
		t.Fatalf("read initial message: %v", err)
	}
	return client
}

// subscriberCount reads the registry under the service lock so -race stays quiet
// while handler goroutines register and unregister.
func subscriberCount(service *Service) int {
	service.mu.RLock()
	defer service.mu.RUnlock()
	return len(service.subscribers)
}

// streamGoroutines counts live goroutines still inside the writer or pinger this
// handler owns.
//
// The frame names were read off a real stack dump rather than guessed. They moved
// once already: when Handler.stream was split to satisfy the 150-line function
// limit, the closures compiled from `(*Handler).stream.funcN` became
// `startWriter.func1` and `startPinger.func1`, and these tests failed loudly with
// "0 handler goroutines while the connection is live". That failure is the reason
// the names are asserted rather than pattern-matched loosely - a looser prefix
// would have silently matched nothing and the tests would have passed vacuously.
//
// Both exact names are counted, not a shared prefix, because the two goroutines
// are the whole subject: no other function in this package may inflate the count.
func streamGoroutines() int {
	buf := make([]byte, 1<<20)
	n := runtime.Stack(buf, true)
	stack := string(buf[:n])
	return strings.Count(stack, "mt5stream.startWriter.func") +
		strings.Count(stack, "mt5stream.startPinger.func")
}

// streamGoroutinesAbove waits until the number of handler goroutines stops
// exceeding baseline, and reports how long that took. It returns false on
// timeout. Callers use it instead of comparing against an absolute count so
// another test's leftovers can never make this one fail.
func streamGoroutinesAbove(baseline int, timeout time.Duration) (int, bool) {
	deadline := time.Now().Add(timeout)
	for {
		current := streamGoroutines() - baseline
		if current <= 0 {
			return current, true
		}
		if time.Now().After(deadline) {
			return current, false
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// waitStreamGoroutinesAtLeast waits until at least want handler goroutines exist
// above baseline. Returns the highest count seen and whether it was reached.
func waitStreamGoroutinesAtLeast(baseline, want int, timeout time.Duration) (int, bool) {
	deadline := time.Now().Add(timeout)
	best := 0
	for {
		current := streamGoroutines() - baseline
		if current > best {
			best = current
		}
		if best >= want {
			return best, true
		}
		if time.Now().After(deadline) {
			return best, false
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// TestSilentPeerIsDisconnected proves the read deadline does its job: a peer that
// completes the handshake, takes the initial message, and then goes quiet without
// ever answering a ping must be dropped.
//
// The client deliberately does NOT read after the handshake. Reading would let
// gorilla's default ping handler answer the ping - that is the healthy case,
// covered by the next test. Not reading means no pong, which is what an abandoned
// tab looks like from the server.
func TestSilentPeerIsDisconnected(t *testing.T) {
	url, service, stop := startLivenessServer(t, browserLiveness{
		pongWait:   150 * time.Millisecond,
		pingPeriod: 100 * time.Millisecond,
		writeWait:  200 * time.Millisecond,
		readLimit:  1 << 20,
	})
	defer stop()

	client := dialStream(t, url)
	defer client.Close()

	if got := subscriberCount(service); got != 1 {
		t.Fatalf("registry holds %d subscribers after handshake, want 1", got)
	}

	// Several multiples of pongWait. This is a "must have happened by now" wait,
	// not a race: waiting longer can only make the assertion more certain.
	time.Sleep(700 * time.Millisecond)

	// The socket must be finished. A read timeout means it is still open, which is
	// exactly the defect: the silent peer was never dropped.
	_ = client.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		if _, _, err := client.ReadMessage(); err != nil {
			var netErr net.Error
			if errors.As(err, &netErr) && netErr.Timeout() {
				t.Fatal("silent peer is still connected after several pongWait periods; the read deadline never fired")
			}
			break
		}
	}

	// Unregistering matters too: a dead browser that stays in the registry keeps
	// receiving every tick forever.
	deadline := time.Now().Add(2 * time.Second)
	for subscriberCount(service) != 0 {
		if time.Now().After(deadline) {
			t.Fatalf("silent peer disconnected but the registry still holds %d subscribers", subscriberCount(service))
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// TestPongRefreshesTheReadDeadline is the other half: a peer that answers every
// ping must survive well past pongWait.
//
// Without the SetPongHandler reset, the deadline armed at connect time would fire
// at pongWait no matter how healthy the peer is. That defect would kill every
// connection roughly once a minute, so the test deliberately outlives several
// pongWait periods instead of checking a single refresh.
func TestPongRefreshesTheReadDeadline(t *testing.T) {
	const pongWait = 300 * time.Millisecond

	baseline := streamGoroutines()
	url, service, stop := startLivenessServer(t, browserLiveness{
		pongWait:   pongWait,
		pingPeriod: 100 * time.Millisecond,
		writeWait:  200 * time.Millisecond,
		readLimit:  1 << 20,
	})
	defer stop()

	client := dialStream(t, url)
	defer client.Close()

	// Reading in a loop lets gorilla's default ping handler write a pong for each
	// ping. The absolute deadline is over four pongWait periods; ending the loop
	// with a timeout means "still connected", which is the pass condition.
	aliveUntil := time.Now().Add(4 * pongWait)
	_ = client.SetReadDeadline(aliveUntil)
	for {
		if _, _, err := client.ReadMessage(); err != nil {
			var netErr net.Error
			if errors.As(err, &netErr) && netErr.Timeout() {
				break // survived the whole window
			}
			t.Fatalf("healthy peer was disconnected before %v elapsed: %v", 4*pongWait, err)
		}
	}

	if remaining := time.Until(aliveUntil); remaining > 100*time.Millisecond {
		t.Fatalf("read loop ended %.0fms early; it did not actually exercise the window", float64(remaining/time.Millisecond))
	}

	// A pong handler that failed to reset the deadline would have closed the
	// subscriber by now.
	if got := subscriberCount(service); got != 1 {
		t.Fatalf("healthy peer survived the window but the registry holds %d subscribers, want 1", got)
	}
	if got, ok := waitStreamGoroutinesAtLeast(baseline, 2, 2*time.Second); !ok {
		t.Fatalf("handler goroutines above baseline = %d while the connection is live, want at least the writer and the pinger", got)
	}
}

// TestHandlerGoroutinesConvergeAfterDisconnect covers the third requirement: once
// the peer goes away, the handler must not leave its writer or pinger behind.
//
// A leaked writer parks on subscriber.Receive and a leaked pinger parks on its
// ticker, so neither is visible from the client. They are visible in the stack,
// which is why this counts frames rather than a process-wide goroutine total.
//
// The ping period is deliberately far longer than the whole test. That is what
// makes the pinger's exit attributable: with a short period its next WriteControl
// would fail on the closed socket and it would return on its own, so the test
// would pass even if it ignored the close signal entirely. That was measured -
// the first version used a 1s period over a 3s window and stayed green with the
// `<-subscriber.Done()` case deleted. A period of one minute removes that exit and
// leaves only the signal path under test.
func TestHandlerGoroutinesConvergeAfterDisconnect(t *testing.T) {
	baseline := streamGoroutines()
	url, service, stop := startLivenessServer(t, browserLiveness{
		pongWait:   5 * time.Second,
		pingPeriod: time.Minute,
		writeWait:  2 * time.Second,
		readLimit:  1 << 20,
	})
	// stop() joins the fiber listener; it must run before the final count.
	defer func() {
		stop()
		if got, ok := streamGoroutinesAbove(baseline, 3*time.Second); !ok {
			t.Fatalf("%d handler goroutines above baseline still running after the server shut down", got)
		}
	}()

	client := dialStream(t, url)
	if got, ok := waitStreamGoroutinesAtLeast(baseline, 2, 2*time.Second); !ok {
		_ = client.Close()
		t.Fatalf("handler goroutines above baseline = %d while connected, want at least 2", got)
	}

	// A clean client close is the ordinary case: tab closed, no error frame.
	_ = client.Close()

	if got, ok := streamGoroutinesAbove(baseline, 3*time.Second); !ok {
		t.Fatalf("%d handler goroutines above baseline still running after the peer disconnected", got)
	}

	if got := subscriberCount(service); got != 0 {
		t.Fatalf("registry holds %d subscribers after the peer disconnected, want 0", got)
	}
}

// TestLivenessDefaultsKeepPingBeforePong guards the shipped numbers rather than
// the test numbers: a ping interval that is not comfortably shorter than the pong
// timeout would make healthy connections flap in production, where the budget is
// 60s and cannot be observed in a unit test.
func TestLivenessDefaultsKeepPingBeforePong(t *testing.T) {
	if defaultBrowserLiveness.pingPeriod >= defaultBrowserLiveness.pongWait {
		t.Fatalf("default ping period (%s) must be shorter than the pong wait (%s)",
			defaultBrowserLiveness.pingPeriod, defaultBrowserLiveness.pongWait)
	}
	if defaultBrowserLiveness.pongWait != 60*time.Second {
		t.Errorf("default pong wait = %s, want the documented 60s", defaultBrowserLiveness.pongWait)
	}
	if defaultBrowserLiveness.writeWait <= 0 || defaultBrowserLiveness.readLimit <= 0 {
		t.Fatalf("write budget and read limit must be positive: writeWait=%s readLimit=%d",
			defaultBrowserLiveness.writeWait, defaultBrowserLiveness.readLimit)
	}
}

// TestBrowserStreamPrefersControlMessages is the RACE-007 guard at the handler
// level: the writer must go through Receive, which drains control-plane state
// first. Reading the raw tick channel would silently reintroduce the blank chart.
//
// This one is a source assertion on purpose. The property is "which channel the
// writer reads", and the observable difference only shows up when a snapshot and
// a tick are queued at the same moment - a scheduling detail a black-box test
// would have to force with sleeps and would still not prove. The queue ordering
// itself is covered behaviourally in stream_queue_test.go; what is checked here is
// only that the handler uses the queue that has that ordering.
func TestBrowserStreamPrefersControlMessages(t *testing.T) {
	source, err := os.ReadFile("handler.go")
	if err != nil {
		t.Fatalf("read handler.go: %v", err)
	}
	body := string(source)
	if !strings.Contains(body, "subscriber.Receive()") {
		t.Error("handler.go writer must call subscriber.Receive() so snapshots are never starved by ticks")
	}
	if strings.Contains(body, "<-subscriber.Messages()") {
		t.Error("handler.go must not read the raw tick channel; that queue is allowed to drop")
	}
}
