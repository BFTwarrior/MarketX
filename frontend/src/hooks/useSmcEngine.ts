"use client";
/**
 * NOTE: keep this module out of tsconfig.test.json's `files` list.
 *
 * It resolves the SMC worker with `new URL(..., import.meta.url)`, which is a
 * bundler-only idiom and has no CommonJS equivalent. The Node test build emits
 * CommonJS because frontend/package.json has no `"type": "module"`, so this file
 * cannot be compiled there (TS1470). No test imports it; it is deliberately
 * excluded.
 *
 * Consequence worth remembering: "collect every file under src automatically"
 * is NOT an option for the test config while the test build is CommonJS, because
 * that would pull this module in. Switching the whole test build to ESM is the
 * only way to make it work, which is out of scope.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useChartSeries } from "@/hooks/useChartSeries";
import { setSmcSnapshotAtom } from "@/store/smcStore";
import { useSetAtom } from "jotai";
import { computeSmc } from "@/services/smc/smcEngine";
import { selectSmcInputWindow } from "@/services/smc/smcInputWindow";
import type { SmcSnapshot } from "@/types";
import {
  beginChartPerformanceMeasure,
  incrementChartPerformanceCounter,
  recordChartPerformanceDuration,
} from "@/services/chartPerformanceProbe";
import {
  getActiveChartBenchmarkCandles,
  subscribeActiveChartBenchmarkCandles,
} from "@/services/chartBenchmarkFixtures";

const THROTTLE_MS = 200;
type SmcCandles = ReturnType<typeof useChartSeries>;
type SmcDispatch = (data: SmcCandles) => void;
type SmcEngineRefs = {
  workerRef: { current: Worker | null };
  reqRef: { current: number };
  lastSentRef: { current: number };
  pendingRef: { current: SmcCandles | null };
  timerRef: { current: ReturnType<typeof setTimeout> | null };
  sentAtRef: { current: Map<number, number> };
  workerInFlightRef: { current: boolean };
  dispatchRef: { current: SmcDispatch | null };
};
type SetSmcSnapshot = (snapshot: SmcSnapshot) => void;

/**
 * Recomputes the SMC snapshot from the visible candles whenever they change,
 * off-loading to a Web Worker when available and throttling so fast replay
 * doesn't flood the pipeline. Falls back to synchronous compute if the worker
 * can't be created (e.g. older browsers / SSR hydration edge cases).
 */
export function useSmcEngine() {
  const chartCandles = useChartSeries();
  const benchmarkCandles = useSyncExternalStore(
    subscribeActiveChartBenchmarkCandles,
    getActiveChartBenchmarkCandles,
    () => null,
  );
  const candles = benchmarkCandles ?? chartCandles;
  const setSnapshot = useSetAtom(setSmcSnapshotAtom);
  const refs: SmcEngineRefs = {
    workerRef: useRef<Worker | null>(null),
    reqRef: useRef(0),
    lastSentRef: useRef(0),
    pendingRef: useRef<SmcCandles | null>(null),
    timerRef: useRef<ReturnType<typeof setTimeout> | null>(null),
    sentAtRef: useRef<Map<number, number>>(new Map()),
    workerInFlightRef: useRef(false),
    dispatchRef: useRef<SmcDispatch | null>(null),
  };

  useSmcWorker(refs, setSnapshot);
  useSmcDispatch(candles, refs, setSnapshot);
}

function useSmcWorker(refs: SmcEngineRefs, setSnapshot: SetSmcSnapshot) {
  useEffect(() => {
    const sentAtStore = refs.sentAtRef.current;
    try {
      const worker = new Worker(
        new URL("../workers/smc.worker.ts", import.meta.url),
      );
      worker.onmessage = (
        e: MessageEvent<{ reqId: number; snapshot?: SmcSnapshot; computeMs?: number }>,
      ) => {
        refs.workerInFlightRef.current = false;
        const sentAt = sentAtStore.get(e.data.reqId);
        if (sentAt != null) {
          const roundTripMs = performance.now() - sentAt;
          recordChartPerformanceDuration("smc.worker.round-trip", roundTripMs, {
            reqId: e.data.reqId,
          });
          if (e.data.computeMs != null) {
            recordChartPerformanceDuration(
              "smc.worker.transfer-and-queue",
              Math.max(0, roundTripMs - e.data.computeMs),
              { reqId: e.data.reqId },
            );
          }
          sentAtStore.delete(e.data.reqId);
        }
        if (e.data.computeMs != null) {
          recordChartPerformanceDuration("smc.worker.compute", e.data.computeMs, {
            reqId: e.data.reqId,
          });
        }
        // Only accept the latest in-flight request.
        if (
          e.data.snapshot &&
          e.data.reqId === refs.reqRef.current &&
          refs.pendingRef.current == null
        ) {
          setSnapshot(e.data.snapshot);
        }
        const pending = refs.pendingRef.current;
        if (pending) {
          if (refs.timerRef.current) clearTimeout(refs.timerRef.current);
          const delay = Math.max(0, THROTTLE_MS - (Date.now() - refs.lastSentRef.current));
          refs.timerRef.current = setTimeout(() => {
            refs.timerRef.current = null;
            const latest = refs.pendingRef.current ?? pending;
            refs.pendingRef.current = null;
            refs.dispatchRef.current?.(latest);
          }, delay);
        }
      };
      refs.workerRef.current = worker;
    } catch {
      refs.workerRef.current = null;
    }
    return () => {
      refs.workerRef.current?.terminate();
      refs.workerRef.current = null;
      refs.workerInFlightRef.current = false;
      if (refs.timerRef.current) clearTimeout(refs.timerRef.current);
      refs.timerRef.current = null;
      refs.pendingRef.current = null;
      sentAtStore.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function useSmcDispatch(
  candles: SmcCandles,
  refs: SmcEngineRefs,
  setSnapshot: SetSmcSnapshot,
) {
  useEffect(() => {
    const dispatch = (data: SmcCandles) => {
      const worker = refs.workerRef.current;
      if (worker && refs.workerInFlightRef.current) {
        refs.pendingRef.current = data;
        incrementChartPerformanceCounter("smc.worker.post.coalesced");
        return;
      }
      const workerData = selectSmcInputWindow(data);
      incrementChartPerformanceCounter(
        "smc.worker.post.candlesAvoided",
        data.length - workerData.length,
      );
      if (worker) {
        const reqId = ++refs.reqRef.current;
        refs.workerInFlightRef.current = true;
        refs.sentAtRef.current.set(reqId, performance.now());
        incrementChartPerformanceCounter("smc.worker.post.calls");
        incrementChartPerformanceCounter("smc.worker.post.candles", workerData.length);
        // Approximation for seven numeric Candle fields; actual structured-clone
        // overhead is browser-specific and can be inspected in the trace.
        incrementChartPerformanceCounter(
          "smc.worker.post.estimatedBytes",
          workerData.length * 56,
        );
        worker.postMessage({ reqId, candles: workerData });
      } else {
        // Synchronous fallback.
        const endMeasure = beginChartPerformanceMeasure("smc.main.compute", {
          candles: workerData.length,
        });
        try {
          setSnapshot(computeSmc(workerData));
        } finally {
          endMeasure();
        }
      }
      refs.lastSentRef.current = Date.now();
    };
    refs.dispatchRef.current = dispatch;

    const now = Date.now();
    const since = now - refs.lastSentRef.current;
    if (since >= THROTTLE_MS) {
      if (refs.timerRef.current) clearTimeout(refs.timerRef.current);
      refs.timerRef.current = null;
      refs.pendingRef.current = null;
      dispatch(candles);
    } else {
      // Coalesce rapid updates (e.g. 100x replay) into one trailing dispatch.
      refs.pendingRef.current = candles;
      if (!refs.timerRef.current) {
        refs.timerRef.current = setTimeout(() => {
          refs.timerRef.current = null;
          const latest = refs.pendingRef.current;
          refs.pendingRef.current = null;
          if (latest) dispatch(latest);
        }, THROTTLE_MS - since);
      }
    }
  }, [
    candles,
    refs.workerRef,
    refs.workerInFlightRef,
    refs.pendingRef,
    refs.reqRef,
    refs.sentAtRef,
    refs.timerRef,
    refs.lastSentRef,
    refs.dispatchRef,
    setSnapshot,
  ]);
}
