import type { MarketDataServiceBinding } from "@/store/marketDataStore";
import type { ConnectionStatus, MarketDataListener, MarketSubscription, Timeframe } from "@/types";
import { requestCustomData, sourceForCustomSymbol } from "../customDataClient";
import { getCustomSources, subscribeCustomSources } from "../customDataSources";
import { forgetCustomSourceHealth, setCustomSourceHealth } from "../customSourceHealth";
import { getMarketSymbol } from "../symbols";

type Poll = {
  sub: MarketSubscription;
  sourceId?: string;
  timer: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
  stopped: boolean;
  status: ConnectionStatus;
  error?: string;
};
type AggregateStatus = "connecting" | "connected" | "error" | "disconnected";

function aggregate(polls: readonly Poll[]): { status: AggregateStatus; error?: string } {
  if (polls.some(poll => poll.status === "connected")) return { status: "connected" };
  if (polls.some(poll => poll.status === "connecting")) return { status: "connecting" };
  const failed = polls.find(poll => poll.status === "error");
  return failed ? { status: "error", error: failed.error } : { status: "disconnected" };
}

/** Polls share the bounded custom HTTP pool; statuses aggregate active polls. */
export class CustomDataProvider implements MarketDataServiceBinding {
  private readonly polls = new Map<string, Poll>();
  private unwatch: (() => void) | null = null;
  constructor(private readonly listener: MarketDataListener) {}

  connect() {
    if (this.unwatch) return;
    this.unwatch = subscribeCustomSources(() => {
      for (const poll of this.polls.values()) {
        try { sourceForCustomSymbol(poll.sub.symbol); }
        catch { this.stop(poll); }
      }
    });
  }

  disconnect() {
    this.polls.forEach(poll => this.stop(poll));
    this.polls.clear();
    this.unwatch?.(); this.unwatch = null;
    this.listener({ type: "status", provider: "custom", status: "disconnected" });
  }

  subscribe(sub: MarketSubscription) {
    this.connect();
    const key = sub.symbol + ":" + (sub.timeframe ?? "quote");
    if (this.polls.get(key) && !this.polls.get(key)!.stopped) return;
    const poll: Poll = {
      sub, sourceId: getMarketSymbol(sub.symbol)?.sourceId,
      timer: null, controller: null, stopped: false, status: "connecting",
    };
    this.polls.set(key, poll);
    void this.run(poll);
  }

  unsubscribe(symbol: string, timeframe?: Timeframe) {
    for (const [key, poll] of this.polls) {
      if (poll.sub.symbol === symbol && (!timeframe || poll.sub.timeframe === timeframe)) {
        this.stop(poll); this.polls.delete(key);
      }
    }
  }

  private publish(sourceId?: string) {
    const active = [...this.polls.values()].filter(poll => !poll.stopped);
    if (sourceId) {
      if (!getCustomSources().some(source => source.id === sourceId)) forgetCustomSourceHealth(sourceId);
      else {
        const state = aggregate(active.filter(poll => poll.sourceId === sourceId));
        setCustomSourceHealth(sourceId, state.status, state.error);
      }
    }
    const state = aggregate(active);
    this.listener({ type: "status", provider: "custom", ...state });
  }

  private stop(poll: Poll) {
    poll.stopped = true;
    if (poll.timer) clearTimeout(poll.timer);
    poll.controller?.abort();
    this.publish(poll.sourceId);
  }

  private async run(poll: Poll) {
    if (poll.stopped) return;
    const controller = new AbortController();
    poll.controller = controller;
    if (poll.status !== "connected") poll.status = "connecting";
    this.publish(poll.sourceId);
    try {
      const data = await requestCustomData(sourceForCustomSymbol(poll.sub.symbol), poll.sub.timeframe ?? "1m", 2, undefined, controller.signal);
      if (poll.stopped || controller.signal.aborted) return;
      if (poll.sub.channels.includes("kline") && poll.sub.timeframe) {
        for (const candle of data.candles) this.listener({ type: "candle", provider: "custom", symbol: poll.sub.symbol, timeframe: poll.sub.timeframe, candle });
      }
      const q = data.quote;
      if (q) {
        const change = q.prevClose === undefined ? 0 : q.last - q.prevClose;
        this.listener({ type: "quote", provider: "custom", symbol: poll.sub.symbol, quote: { ...q, symbol: poll.sub.symbol, volume: q.volume ?? 0, change, changePct: q.prevClose ? change / q.prevClose * 100 : 0 } });
      }
      poll.status = "connected"; poll.error = undefined;
      this.publish(poll.sourceId);
    } catch (error) {
      if (!poll.stopped) {
        poll.status = "error";
        poll.error = error instanceof Error ? error.message : "数据源请求失败";
        this.publish(poll.sourceId);
      }
    } finally {
      poll.controller = null;
      if (!poll.stopped) poll.timer = setTimeout(() => void this.run(poll), 5_000);
    }
  }
}
