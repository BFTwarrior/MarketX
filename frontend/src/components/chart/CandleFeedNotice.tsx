import { useAtomValue } from "jotai";
import { subscriptionKey, type Timeframe } from "@/types";
import { useI18n } from "@/hooks/useI18n";
import { feedHealthAtom } from "@/store/marketFeedHealth";
import { AGGREGATED_TIMEFRAME_SOURCE } from "@/services/market-data/timeframeAggregation";

export function CandleFeedNotice({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const health = useAtomValue(feedHealthAtom);
  const { t } = useI18n();
  const base = AGGREGATED_TIMEFRAME_SOURCE[timeframe]?.timeframe ?? timeframe;
  if (!health[subscriptionKey(symbol, base)]?.failed) return null;
  return (
    <div role="status" data-chart-feed-error
      className="pointer-events-none absolute bottom-8 left-2 z-30 bg-terminal-panel px-2 py-1 text-xs text-ink-muted">
      {t("chart.history.loadFailure")} · {t("execution.status.reconnecting")}
    </div>
  );
}
