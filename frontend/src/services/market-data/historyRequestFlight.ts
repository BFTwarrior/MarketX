interface HistoryRequestFlight<T> {
  controller: AbortController;
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
  consumers: number;
  settled: boolean;
}

function aborted(signal: AbortSignal): DOMException {
  return new DOMException("The history request was aborted", "AbortError");
}

function createFlight<T>(): HistoryRequestFlight<T> {
  const controller = new AbortController();
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return {
    controller,
    promise,
    resolve,
    reject,
    consumers: 0,
    settled: false,
  };
}

function startFlight<T>(
  flight: HistoryRequestFlight<T>,
  start: (signal: AbortSignal) => Promise<T>,
  onSettled: () => void,
): void {
  let request: Promise<T>;
  try {
    request = Promise.resolve(start(flight.controller.signal));
  } catch (error) {
    request = Promise.reject(error);
  }
  void request.then(
    (value) => {
      flight.settled = true;
      onSettled();
      flight.resolve(value);
    },
    (error: unknown) => {
      flight.settled = true;
      onSettled();
      flight.reject(error);
    },
  );
}

/** Shares identical in-flight work only; settled results are never cached. */
export class HistoryRequestFlightPool {
  private readonly flights = new Map<string, HistoryRequestFlight<unknown>>();

  constructor(private readonly maxKeys = 16) {
    if (!Number.isInteger(maxKeys) || maxKeys < 1) {
      throw new RangeError("History request flight capacity must be a positive integer");
    }
  }

  run<T>(
    key: string,
    signal: AbortSignal | undefined,
    start: (signal: AbortSignal) => Promise<T>,
    clone: (value: T) => T,
  ): Promise<T> {
    if (signal?.aborted) return Promise.reject(aborted(signal));

    let flight = this.flights.get(key) as HistoryRequestFlight<T> | undefined;
    if (!flight && this.flights.size >= this.maxKeys) {
      // Capacity must not turn a fast history read into a queued one.
      const unshared = createFlight<T>();
      startFlight(unshared, start, () => undefined);
      return this.subscribe(unshared, signal, clone);
    }

    if (!flight) {
      flight = createFlight<T>();
      this.flights.set(key, flight as unknown as HistoryRequestFlight<unknown>);
      const created = flight;
      startFlight(created, start, () => this.release(key, created));
    }

    return this.subscribe(flight, signal, clone, () => {
      if (this.flights.get(key) === flight) this.flights.delete(key);
    });
  }

  private subscribe<T>(
    flight: HistoryRequestFlight<T>,
    signal: AbortSignal | undefined,
    clone: (value: T) => T,
    detach?: () => void,
  ): Promise<T> {
    flight.consumers += 1;
    return new Promise<T>((resolve, reject) => {
      let active = true;
      const finish = () => {
        if (!active) return false;
        active = false;
        signal?.removeEventListener("abort", onAbort);
        flight.consumers -= 1;
        return true;
      };
      const onAbort = () => {
        if (!finish()) return;
        reject(aborted(signal!));
        if (flight.consumers === 0 && !flight.settled) {
          detach?.();
          flight.controller.abort();
        }
      };

      // Always observe the shared promise before cancellation can remove its
      // final consumer. `start()` may abort synchronously before it returns.
      void flight.promise.then(
        (value) => {
          if (!finish()) return;
          try {
            resolve(clone(value));
          } catch (error) {
            reject(error);
          }
        },
        (error: unknown) => {
          if (finish()) reject(error);
        },
      );

      signal?.addEventListener("abort", onAbort, { once: true });
      // Close the race with a signal that aborts as this subscriber is attached.
      if (signal?.aborted) onAbort();
    });
  }

  private release<T>(key: string, flight: HistoryRequestFlight<T>): void {
    if (this.flights.get(key) === flight) this.flights.delete(key);
  }
}
