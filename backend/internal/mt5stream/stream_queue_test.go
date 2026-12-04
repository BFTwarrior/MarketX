package mt5stream

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// newTestSubscriber builds a subscriber without a running Service. The queues
// under test are self-contained, so no bridge or HTTP server is needed.
func newTestSubscriber() *TickSubscriber {
	service := NewService(Config{})
	return &TickSubscriber{
		id:      1,
		service: service,
		symbols: make(map[string]struct{}),
		send:    make(chan TickStreamMessage, tickStreamBuffer),
		control: make(chan TickStreamMessage, controlStreamBuffer),
		done:    make(chan struct{}),
	}
}

// TestSlowSubscriberKeepsSnapshotWhenTickQueueIsFull is the regression test for
// RACE-007. Before the queue split, one drop-oldest path served every message
// type, so a slow client's snapshot could be evicted by the burst of ticks that
// arrived *after* it.
//
// Order matters and an earlier version of this test got it wrong: it filled the
// tick queue first and then enqueued the snapshot, which is the easy case - the
// snapshot lands in a queue that is still empty. The real failure was the
// reverse: the snapshot is enqueued while the client is momentarily behind, and
// the ticks that follow evict it from the shared queue. This test enqueues in
// that original order, so it would fail against the pre-split single queue.
func TestSlowSubscriberKeepsSnapshotWhenTickQueueIsFull(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	// The client is subscribed but momentarily not draining yet. Its snapshot is
	// queued while the connection is still healthy.
	snapshot := TickStreamMessage{Type: "snapshot", Symbols: []string{"BTCUSDT"}}
	subscriber.enqueue(snapshot)

	// Then the market moves: far more ticks arrive than the queue can hold. With a
	// single shared drop-oldest queue these evict the snapshot.
	for index := 0; index < tickStreamBuffer; index++ {
		subscriber.enqueue(TickStreamMessage{Type: "tick"})
	}

	// The snapshot must still be the first thing the writer sees.
	message, ok := subscriber.Receive()
	if !ok {
		t.Fatal("subscriber closed unexpectedly")
	}
	if message.Type != "snapshot" {
		t.Fatalf("first message after a tick burst = %q, want the queued snapshot", message.Type)
	}
	if len(message.Symbols) != 1 || message.Symbols[0] != "BTCUSDT" {
		t.Fatalf("snapshot payload was lost: %+v", message)
	}

	// And the droppable queue must still be at capacity, not drained to make room:
	// the split is what saves the snapshot, not a bigger buffer. Exactly
	// tickStreamBuffer ticks were enqueued into a queue of that size, so none was
	// dropped and the drain is a known, finite count. Receive blocks when both
	// queues are empty, so the loop must be bounded.
	for index := 0; index < tickStreamBuffer; index++ {
		next, alive := subscriber.Receive()
		if !alive {
			t.Fatalf("subscriber closed after %d drained ticks", index)
		}
		if next.Type != "tick" {
			t.Fatalf("drain %d: got %q, want only ticks behind the snapshot", index, next.Type)
		}
	}
}

// TestTickQueueStillDropsOldestWhenFull pins the behaviour that must not change:
// ticks are self-healing, so the newest price wins over an unread backlog.
func TestTickQueueStillDropsOldestWhenFull(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	for index := 0; index < tickStreamBuffer; index++ {
		subscriber.enqueue(TickStreamMessage{Type: "tick", Source: "old"})
	}
	newest := TickStreamMessage{Type: "tick", Source: "newest"}
	subscriber.enqueue(newest)

	// Drain everything; the newest message must be present and the queue must not
	// have grown past capacity.
	seen := 0
	var last TickStreamMessage
	for message, ok := subscriber.Receive(); ok; message, ok = subscriber.Receive() {
		last = message
		seen++
		if seen >= tickStreamBuffer {
			break
		}
	}
	if seen != tickStreamBuffer {
		t.Fatalf("drained %d tick messages, want %d", seen, tickStreamBuffer)
	}
	if last.Source != "newest" {
		t.Fatalf("newest tick was dropped; last message source = %q", last.Source)
	}
}

// TestControlQueueOverflowClosesSubscriber documents the deliberate choice: a
// client far enough behind to fill the control queue can never catch up, so it
// is closed and the browser reconnects to get a fresh snapshot, rather than the
// snapshot being silently discarded.
//
// The close is asynchronous because it must not run on the broadcast goroutine,
// so this waits for the signal instead of assuming it already happened.
func TestControlQueueOverflowClosesSubscriber(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	for index := 0; index < controlStreamBuffer; index++ {
		subscriber.enqueue(TickStreamMessage{Type: "snapshot"})
	}
	// This one overflows the control queue.
	subscriber.enqueue(TickStreamMessage{Type: "snapshot"})

	select {
	case <-subscriber.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("control queue overflow did not close the subscriber")
	}
}

// TestStatusAndMarketStatusAreTreatedAsControlState guards the message-type
// classification itself. If a new state message is added without being listed
// here, it would silently become droppable.
func TestStatusAndMarketStatusAreTreatedAsControlState(t *testing.T) {
	for _, messageType := range []string{"snapshot", "status", "market_status"} {
		if !(TickStreamMessage{Type: messageType}).carriesInitialState() {
			t.Fatalf("%q must be treated as control-plane state", messageType)
		}
	}
	for _, messageType := range []string{"tick", "", "unknown"} {
		if (TickStreamMessage{Type: messageType}).carriesInitialState() {
			t.Fatalf("%q must not be treated as control-plane state", messageType)
		}
	}
}

// TestReceiveDrainsControlBeforeTicks pins the write ordering: state first, so a
// snapshot is not stuck behind a burst of quotes.
func TestReceiveDrainsControlBeforeTicks(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	subscriber.enqueue(TickStreamMessage{Type: "tick"})
	subscriber.enqueue(TickStreamMessage{Type: "status"})

	message, ok := subscriber.Receive()
	if !ok {
		t.Fatal("subscriber closed unexpectedly")
	}
	if message.Type != "status" {
		t.Fatalf("first message = %q, want control-plane status before tick", message.Type)
	}
	message, ok = subscriber.Receive()
	if !ok {
		t.Fatal("subscriber closed unexpectedly")
	}
	if message.Type != "tick" {
		t.Fatalf("second message = %q, want the queued tick", message.Type)
	}
}

// TestConcurrentEnqueueAndReceiveIsRaceFree is a bounded stress test, not a
// proof. `go test -race` needs cgo and this machine has no C toolchain, so it
// cannot run here; this test is what replaces it and it is strictly weaker.
//
// An earlier version of this test asserted nothing at all and could pass purely
// because the control queue overflowed: 500 status messages against 64 slots
// closes the subscriber early, after which every remaining enqueue is a no-op.
// That version proved nothing. This one keeps the control queue from overflowing
// and asserts the counts, so a broken split fails instead of silently passing.
//
// Termination relies on the one guarantee the split provides: control-plane
// messages are never evicted. The consumer can therefore wait for all of them.
// It must not wait for a fixed total, because ticks are dropped by design and
// such a loop would block forever.
//
// What it can catch: control-plane state silently vanishing, enqueue writing
// into a closed subscriber, a writer that stops draining, a subscriber that
// closes when it should not.
// What it cannot catch: a data race. Only the race detector sees those.
func TestConcurrentEnqueueAndReceiveIsRaceFree(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	const statusRounds = 20 // well under controlStreamBuffer, so no overflow close
	const tickRounds = 2000

	established := make(chan struct{})
	var wait sync.WaitGroup
	wait.Add(1)
	go func() {
		defer wait.Done()
		for index := 0; index < tickRounds; index++ {
			subscriber.enqueue(TickStreamMessage{Type: "tick", Source: "stress"})
		}
		// Status goes last so the consumer can recognise that the burst is over.
		for index := 0; index < statusRounds; index++ {
			subscriber.enqueue(TickStreamMessage{Type: "status", Source: "stress"})
		}
		close(established)
	}()
	var receivedTicks, receivedStatus int
	consumerDone := make(chan struct{})
	go func() {
		defer close(consumerDone)
		for receivedStatus < statusRounds {
			message, ok := subscriber.Receive()
			if !ok {
				return
			}
			if message.Source != "stress" {
				t.Errorf("received a stray message: %+v", message)
				return
			}
			switch message.Type {
			case "status":
				receivedStatus++
			case "tick":
				receivedTicks++
			default:
				t.Errorf("unexpected message type %q", message.Type)
				return
			}
		}
	}()

	select {
	case <-established:
	case <-consumerDone:
	case <-time.After(5 * time.Second):
		t.Fatal("producer never finished; the tick path looks blocked")
	}
	wait.Wait()

	// Bound the wait: if a status message were lost without closing the
	// subscriber, Receive would block on two empty queues forever and the test
	// would hang instead of reporting the defect.
	select {
	case <-consumerDone:
	case <-time.After(5 * time.Second):
		t.Fatalf("consumer stalled after %d/%d status messages; control-plane state was lost",
			receivedStatus, statusRounds)
	}

	// Nothing may overflow: 20 status messages are well inside the 64-slot buffer,
	// and the writer is draining continuously.
	select {
	case <-subscriber.Done():
		t.Fatal("subscriber closed during a run that never overflows the control queue")
	default:
	}

	if receivedStatus != statusRounds {
		t.Fatalf("received %d status messages, want all %d", receivedStatus, statusRounds)
	}
	// Ticks are allowed to be dropped, but not to invent messages.
	if receivedTicks > tickRounds {
		t.Fatalf("received %d ticks, more than the %d enqueued", receivedTicks, tickRounds)
	}
	if receivedTicks == 0 {
		t.Fatal("the writer received no ticks at all; the tick path looks blocked")
	}
}

// TestCloseRunsTransportTeardownExactlyOnce is the P2 guard: closing a
// subscriber must end the transport it feeds, because "close on overflow" is
// only useful if the browser actually loses its connection and reconnects. If
// the hook were dropped, overflow would silently stop delivery on a socket that
// stays open and idle.
func TestCloseRunsTransportTeardownExactlyOnce(t *testing.T) {
	subscriber := newTestSubscriber()

	var transportCloses int
	subscriber.BindTransport(func() { transportCloses++ })

	subscriber.Close()
	subscriber.Close() // idempotent: the deferred call in the handler may repeat it

	if transportCloses != 1 {
		t.Fatalf("transport teardown ran %d times, want exactly 1", transportCloses)
	}
}

// TestBindTransportAfterCloseStillTearsDown covers the race the handler can hit:
// a subscriber whose control queue overflows on the very first broadcast, before
// BindTransport is called. The hook would never fire on its own, so binding must
// notice the already-closed state and run it immediately.
func TestBindTransportAfterCloseStillTearsDown(t *testing.T) {
	subscriber := newTestSubscriber()

	subscriber.Close()

	var transportCloses int
	subscriber.BindTransport(func() { transportCloses++ })

	if transportCloses != 1 {
		t.Fatalf("transport teardown ran %d times after a late bind, want 1", transportCloses)
	}
}

// TestBindAndCloseSequentialOrdersRunTeardownOnce covers the two orderings that
// can be produced deterministically, and says nothing about the overlapping one.
//
// The race being guarded is narrow: BindTransport sets the hook, unlocks, then
// checks whether done is already closed. Close must run *between* those two steps
// for a shared gate to be needed at all. No sequential order and no unguided
// goroutine loop produces that reliably - an earlier version of this test looped
// 200 concurrent attempts and claimed to cover the race, which it could not.
//
// teardownOnce is what makes the overlapping case safe, and that is asserted by
// reading the code, not by this test. What this test does verify is that neither
// ordering double-runs the hook, which is the observable part of the same
// invariant.
func TestBindAndCloseSequentialOrdersRunTeardownOnce(t *testing.T) {
	t.Run("bind completes before close", func(t *testing.T) {
		subscriber := newTestSubscriber()
		var calls atomic.Int32
		subscriber.BindTransport(func() { calls.Add(1) })
		subscriber.Close()
		subscriber.Close()
		if got := calls.Load(); got != 1 {
			t.Fatalf("teardown ran %d times, want 1", got)
		}
	})

	t.Run("close completes before bind", func(t *testing.T) {
		subscriber := newTestSubscriber()
		var calls atomic.Int32
		subscriber.Close()
		subscriber.BindTransport(func() { calls.Add(1) })
		if got := calls.Load(); got != 1 {
			t.Fatalf("teardown ran %d times, want 1", got)
		}
	})

	// Same two orders with close on another goroutine, joined before asserting.
	// Still not the narrow interleaving; included because it exercises the real
	// concurrency path rather than only sequential calls.
	for attempt := 0; attempt < 50; attempt++ {
		subscriber := newTestSubscriber()
		var calls atomic.Int32
		hook := func() { calls.Add(1) }

		done := make(chan struct{})
		go func() {
			defer close(done)
			subscriber.Close()
		}()
		subscriber.BindTransport(hook)
		<-done

		select {
		case <-subscriber.Done():
		default:
			t.Fatalf("attempt %d: subscriber not closed", attempt)
		}
		if got := calls.Load(); got != 1 {
			t.Fatalf("attempt %d: teardown ran %d times, want 1", attempt, got)
		}
	}
}

// TestCloseRemovesRegistrationEvenAfterOnceIsSpent pins why unregister lives
// outside the sync.Once.
//
// sync.Once marks itself done even when the closure panics, so a close that dies
// half way can never run its body again. If unregistering sat inside that body,
// every later Close would be a no-op and the service registry would keep the dead
// subscriber forever, feeding it ticks it can never deliver. Unregister is an
// idempotent map delete, so running it on every Close is free and survives the
// spent-once case.
func TestCloseRemovesRegistrationEvenAfterOnceIsSpent(t *testing.T) {
	service := NewService(Config{})
	subscriber := service.RegisterTickSubscriber()

	service.mu.RLock()
	before := len(service.subscribers)
	service.mu.RUnlock()
	if before != 1 {
		t.Fatalf("registry started with %d subscribers, want 1", before)
	}

	subscriber.Close()

	service.mu.RLock()
	after := len(service.subscribers)
	service.mu.RUnlock()
	if after != 0 {
		t.Fatalf("registry still holds %d subscribers after Close, want 0", after)
	}

	// A second Close takes the already-spent-once path. It must be harmless and
	// must not repopulate the registry.
	subscriber.Close()
	service.mu.RLock()
	stillEmpty := len(service.subscribers)
	service.mu.RUnlock()
	if stillEmpty != 0 {
		t.Fatalf("a repeated Close left %d subscribers in the registry", stillEmpty)
	}
}

// TestOverflowDoesNotBlockTheBroadcastCaller pins the one property the overflow
// path must guarantee synchronously: enqueue returns without running the
// teardown, so one wedged subscriber cannot stall delivery to the others.
//
// It deliberately says nothing about how many goroutines the overflow spawns.
// That would need goroutine counting, and a test that approximated it was shown
// to have no discrimination (removing the spawn latch still passed). The single
// spawn is a design argument enforced by closeQueued, not a test result; see the
// README's limits section.
func TestOverflowDoesNotBlockTheBroadcastCaller(t *testing.T) {
	subscriber := newTestSubscriber()
	defer subscriber.Close()

	release := make(chan struct{})
	entered := make(chan struct{})
	var once sync.Once
	subscriber.BindTransport(func() {
		once.Do(func() { close(entered) })
		<-release
	})

	for index := 0; index < controlStreamBuffer; index++ {
		subscriber.enqueue(TickStreamMessage{Type: "snapshot"})
	}

	// Many overflowing enqueues from many goroutines. Teardown is parked, so any
	// caller that ran it inline would be stuck here.
	var wait sync.WaitGroup
	for worker := 0; worker < 16; worker++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			for attempt := 0; attempt < 50; attempt++ {
				subscriber.enqueue(TickStreamMessage{Type: "snapshot"})
			}
		}()
	}

	select {
	case <-entered:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatal("overflow never started a close")
	}

	drained := make(chan struct{})
	go func() {
		wait.Wait()
		close(drained)
	}()
	select {
	case <-drained:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatal("overflowing enqueues stayed blocked while teardown was parked")
	}
	close(release)

	select {
	case <-subscriber.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("subscriber never closed")
	}
}
