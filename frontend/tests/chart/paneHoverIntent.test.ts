import assert from "node:assert/strict";
import test from "node:test";
import { createPaneHoverIntent } from "../../src/components/chart/paneHoverIntent";

function fakeTimers() {
  let nextId = 0;
  let now = 0;
  const tasks = new Map<number, { at: number; callback: () => void }>();
  return {
    setTimeout(callback: () => void, delay: number) {
      const id = ++nextId;
      tasks.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout(id: unknown) {
      tasks.delete(id as number);
    },
    advance(ms: number) {
      now += ms;
      const due = [...tasks.entries()].filter(([, task]) => task.at <= now);
      for (const [id, task] of due) {
        tasks.delete(id);
        task.callback();
      }
    },
    get pendingCount() { return tasks.size; },
  };
}

test("ordinary pane hover activates only after 80ms without further movement", () => {
  const timers = fakeTimers();
  const activated: number[] = [];
  const intent = createPaneHoverIntent((slot) => activated.push(slot), timers);

  intent.schedule(3);
  timers.advance(79);
  assert.deepEqual(activated, []);
  intent.schedule(3);
  timers.advance(79);
  assert.deepEqual(activated, []);
  timers.advance(1);
  assert.deepEqual(activated, [3]);
});

test("passing through a pane cancels its intent while the next stationary pane may activate", () => {
  const timers = fakeTimers();
  const activated: number[] = [];
  const intent = createPaneHoverIntent((slot) => activated.push(slot), timers);

  intent.schedule(2);
  timers.advance(40);
  intent.cancel();
  intent.schedule(1);
  timers.advance(79);
  assert.deepEqual(activated, []);
  timers.advance(1);
  assert.deepEqual(activated, [1]);
  assert.equal(timers.pendingCount, 0);
});

test("pointerdown and replay selection activate immediately and cancel timers", () => {
  const timers = fakeTimers();
  const activated: number[] = [];
  const intent = createPaneHoverIntent((slot) => activated.push(slot), timers);

  intent.schedule(0);
  intent.activateImmediately(3);
  intent.schedule(1, { immediate: true });
  timers.advance(80);

  assert.deepEqual(activated, [3, 1]);
  assert.equal(timers.pendingCount, 0);
});
