package mt5stream

import (
	"net"
	"os"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gorilla/websocket"
)

// TestRACE006AcceptanceShippedBudget is the real-machine acceptance for
// RACE-006, as BUGS.md B2 describes it: "establish a connection, suspend the
// peer, watch whether the read deadline fires."
//
// It is the only test in this package that runs the SHIPPED budget - 60s pong
// wait, 54s ping cadence - rather than a millisecond injection. Everything else
// proves the mechanism; this proves the numbers that actually reach production.
//
// It is guarded by an environment variable because it takes over a minute:
//
//	MT5STREAM_RACE006_ACCEPT=1 go test ./internal/mt5stream/ -run TestRACE006Acceptance -v -timeout 5m
//
// Without the variable it skips, so the normal suite stays fast. That is a
// deliberate trade: a 60-second test in the default suite would get the suite
// shortened, not the budget verified.
//
// What "suspend the peer" means here: the client completes the handshake, reads
// the initial status message, and then stops reading forever. Because gorilla
// answers pings from inside ReadMessage, never reading means never ponging - the
// same thing the server sees when a browser tab is frozen or the machine is
// suspended with the socket open.
func TestRACE006AcceptanceShippedBudget(t *testing.T) {
	if testing.Short() {
		t.Skip("acceptance run takes over a minute; skipped in -short")
	}
	if os.Getenv("MT5STREAM_RACE006_ACCEPT") == "" {
		t.Skip("set MT5STREAM_RACE006_ACCEPT=1 to run the 60-second acceptance")
	}

	// Deliberately NOT using withLiveness: this test exists to exercise
	// defaultBrowserLiveness, the values production ships.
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

	_ = client.SetReadDeadline(time.Now().Add(5 * time.Second))
	if _, _, err := client.ReadMessage(); err != nil {
		t.Fatalf("read initial status: %v", err)
	}
	if got := subscriberCount(service); got != 1 {
		t.Fatalf("registry holds %d subscribers after handshake, want 1", got)
	}

	// The peer is now silent. The budget is 60s; allow 2x plus slack for the
	// ping cadence, so a pass means "the deadline fired on schedule", not "the
	// machine was fast".
	//
	// The observation is deliberately server-side: poll the subscriber registry
	// rather than reading from the client and interpreting the error. Reading from
	// the client conflates two different events - "the client's own read deadline
	// expired" and "the server closed the socket" - and an earlier version of this
	// test got that wrong, reporting a failure at 150s while the registry had
	// already dropped the subscriber. What matters for RACE-006 is that the server
	// stops holding the connection, so that is what is measured.
	const observe = 150 * time.Second
	start := time.Now()
	deadline := time.Now().Add(observe)
	for subscriberCount(service) != 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	elapsed := time.Since(start)

	if subscriberCount(service) != 0 {
		// The socket may still have been closed; read once to tell the two apart
		// before failing, so the message says which problem this is.
		_ = client.SetReadDeadline(time.Now().Add(2 * time.Second))
		_, _, readErr := client.ReadMessage()
		t.Fatalf("server-side subscriber survived %s with a silent peer (pong wait is %s); "+
			"client read: %v", elapsed.Round(time.Second), defaultBrowserLiveness.pongWait, readErr)
	}
	t.Logf("server dropped the silent peer after %s (budget: %s pong wait, %s ping cadence)",
		elapsed.Round(time.Millisecond), defaultBrowserLiveness.pongWait, defaultBrowserLiveness.pingPeriod)

	// Sanity: it must not drop so early that the deadline clearly is not what did
	// it. A drop inside the pong wait would mean something else (a write error, an
	// overflow) ended the connection and the deadline was never tested.
	if elapsed < defaultBrowserLiveness.pongWait {
		t.Fatalf("peer was dropped after %s, before the %s pong wait elapsed; "+
			"the deadline is not what closed it, so this run proves nothing",
			elapsed.Round(time.Millisecond), defaultBrowserLiveness.pongWait)
	}
	// And it must not take grossly longer than the budget, or the disconnect came
	// from something other than the deadline.
	if elapsed > 2*defaultBrowserLiveness.pongWait {
		t.Fatalf("peer was dropped after %s, more than twice the %s pong wait; "+
			"the deadline firing this late means it is not the mechanism in control",
			elapsed.Round(time.Second), defaultBrowserLiveness.pongWait)
	}

	for streamGoroutines() > 0 {
		if time.Now().After(deadline) {
			t.Fatalf("socket closed but %d handler goroutines are still running", streamGoroutines())
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Logf("subscriber unregistered and handler goroutines joined")
}