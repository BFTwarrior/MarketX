"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getDefaultStore } from "jotai";
import { useAtomValue, useSetAtom } from "jotai";
import { Check, CirclePlus, Plug, PlugZap, Trash2, X } from "lucide-react";
import { setSymbolAtom, symbolAtom, timeframeAtom } from "@/store/chartStore";
import { marketSymbolsAtom } from "@/store/marketSymbolStore";
import { getAllMarketSymbols } from "@/services/market-data/symbols";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { requestCustomData } from "@/services/market-data/customDataClient";
import { getCustomSourceHealth, subscribeCustomSourceHealth, setCustomSourceHealth, type CustomSourceHealth } from "@/services/market-data/customSourceHealth";
import {
  customSourceSymbol,
  getCustomSources,
  getCustomToken,
  getCustomSourceRevision,
  hydrateCustomSources,
  removeCustomSource,
  saveCustomSource,
  subscribeCustomSources,
  validateCustomSource,
  type CustomDataSource,
} from "@/services/market-data/customDataSources";
import {
  createCustomDataSourceDraft,
  getCustomDataSourceCardModel,
  customSourceFallback,
  type CustomDataSourceDraft,
} from "./customDataSourcesPanelModel";

const EMPTY: readonly CustomDataSource[] = [];
const EMPTY_HEALTH: Readonly<Record<string, CustomSourceHealth>> = {};
const SAMPLE_PAYLOAD = JSON.stringify({
  candles: [{ time: 1792500000, open: 100, high: 102, low: 99, close: 101, volume: 20, closed: true }],
  quote: { last: 101, timestamp: 1792500060000, prevClose: 100, high: 102, low: 99, bid: 100.9, ask: 101.1 },
}, null, 2);

export function CustomDataSourcesRuntime() {
  useEffect(() => {
    const sync = () => getDefaultStore().set(marketSymbolsAtom, getAllMarketSymbols());
    const unsubscribe = subscribeCustomSources(sync);
    hydrateCustomSources();
    sync();
    return unsubscribe;
  }, []);
  return null;
}

function sourceDraftToModel(draft: CustomDataSourceDraft, id: string): CustomDataSource {
  return validateCustomSource({
    id,
    name: draft.name,
    endpoint: draft.endpoint,
    symbol: draft.symbol,
    pricePrecision: Number(draft.pricePrecision),
    enabled: true,
  });
}

export function CustomDataSourcesPanel() {
  const sources = useSyncExternalStore(subscribeCustomSources, getCustomSources, () => EMPTY);
  const health = useSyncExternalStore(subscribeCustomSourceHealth, getCustomSourceHealth, () => EMPTY_HEALTH);
  const chartSymbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const [draft, setDraft] = useState<CustomDataSourceDraft>(() => createCustomDataSourceDraft());
  const [formMode, setFormMode] = useState<"new" | "edit" | null>(null);
  const [message, setMessage] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [unavailableSelection, setUnavailableSelection] = useState("");
  const [busySourceIds, setBusySourceIds] = useState<ReadonlySet<string>>(() => new Set());
  const alive = useRef(true);
  const formGeneration = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; formGeneration.current += 1; }; }, []);

  const updateDraft = (field: keyof CustomDataSourceDraft, value: string) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
  };

  const startNew = () => {
    formGeneration.current += 1;
    setDraft(createCustomDataSourceDraft());
    setFormMode("new");
    setMessage("新来源尚未保存；密钥只保存在当前页面内存。 ");
  };

  const startEdit = (source: CustomDataSource) => {
    formGeneration.current += 1;
    setDraft({
      id: source.id,
      name: source.name,
      endpoint: source.endpoint,
      symbol: source.symbol,
      pricePrecision: String(source.pricePrecision),
      token: "",
    });
    setFormMode("edit");
    setMessage("编辑现有来源。密钥不会回填；如需认证，请重新输入。 ");
  };

  const fallbackFrom = (source: CustomDataSource) => {
    const canonicalSymbol = customSourceSymbol(source);
    getMarketDataService().unsubscribe(canonicalSymbol);
    if (chartSymbol !== canonicalSymbol) return;
    const fallback = customSourceFallback(getAllMarketSymbols(), source.id);
    if (fallback) { setSymbol(fallback); setUnavailableSelection(""); }
    else setUnavailableSelection("当前图表来源已断开或删除，暂无可用替代来源。请新增或启用来源，再选择到图表。");
  };

  const sourceIdForDraft = () => {
    if (draft.id) return draft.id;
    let id = `api-${Date.now().toString(36)}`;
    let suffix = 1;
    while (sources.some((source) => source.id === id)) {
      id = `api-${Date.now().toString(36)}-${suffix}`;
      suffix += 1;
    }
    return id;
  };

  const testDraft = async () => {
    setFormBusy(true);
    setMessage("");
    try {
      const source = sourceDraftToModel(draft, sourceIdForDraft());
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, draft.token);
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
      setMessage(`测试成功：${result.candles.length} 根 K 线；quote：${result.quote ? "已返回" : "未返回"}。来源配置未更改。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "连接测试失败");
    } finally {
      setFormBusy(false);
    }
  };

  const saveDraftAndEnable = async () => {
    const generation = formGeneration.current;
    setFormBusy(true);
    setMessage("");
    try {
      const source = sourceDraftToModel(draft, sourceIdForDraft());
      const revision = getCustomSourceRevision(source.id);
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, draft.token);
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
      if (!alive.current || generation !== formGeneration.current) return;
      const previous = sources.find((item) => item.id === source.id);
      const keepChartSelection = previous !== undefined && chartSymbol === customSourceSymbol(previous);
      // Commit only if this source still has the identity validated above.
      // A delete, disconnect or edit while awaiting HTTP invalidates the save.
      saveCustomSource(source, draft.token, revision);
      setCustomSourceHealth(source.id,"connected");
      if (previous) fallbackFrom(previous);
      if (keepChartSelection) setSymbol(customSourceSymbol(source));
      setDraft({ ...draft, id: source.id, token: "" });
      setFormMode(null);
      setMessage(`已启用 ${source.name}。启用状态仅表示配置已开启，不代表接口实时可用。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "连接失败；来源配置未更改");
    } finally {
      setFormBusy(false);
    }
  };

  const connectSource = async (source: CustomDataSource) => {
    const revision = getCustomSourceRevision(source.id);
    setBusySourceIds((previous) => new Set(previous).add(source.id));
    setMessage("");
    try {
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, getCustomToken(source.id));
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
      if (!alive.current) return;
      saveCustomSource({ ...source, enabled: true }, getCustomToken(source.id), revision);
      setCustomSourceHealth(source.id,"connected");
      setMessage(`已启用 ${source.name}。启用状态仅表示配置已开启，不代表接口实时可用。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `${source.name} 连接失败；其他来源未更改`);
    } finally {
      setBusySourceIds((previous) => {
        const next = new Set(previous);
        next.delete(source.id);
        return next;
      });
    }
  };

  const disconnectSource = (source: CustomDataSource) => {
    fallbackFrom(source);
    saveCustomSource({ ...source, enabled: false }, getCustomToken(source.id));
    setMessage(`已断开 ${source.name}；其他来源保持原状。`);
  };

  const deleteSource = (source: CustomDataSource) => {
    fallbackFrom(source);
    removeCustomSource(source.id);
    setMessage(`已删除 ${source.name}；其他来源保持原状。`);
  };

  const selectForChart = (source: CustomDataSource) => {
    if (!source.enabled) {
      setMessage("请先连接并启用此来源，再选择到图表。");
      return;
    }
    setSymbol(customSourceSymbol(source));
    setUnavailableSelection("");
    setMessage(`图表正在使用 ${source.name}。其他已启用来源继续保留。`);
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-3 text-[13px] text-ink">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">自定义行情 API</h3>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            管理多个标准 HTTP JSON 行情源。密钥只保存在当前页面内存，刷新后需重新输入。
          </p>
        </div>
        <button
          type="button"
          onClick={startNew}
          disabled={formBusy}
          className="inline-flex shrink-0 items-center gap-1 rounded bg-brand px-3 py-2 text-white"
        >
          <CirclePlus size={15} aria-hidden="true" />新增数据源
        </button>
      </header>
      {unavailableSelection && <p role="alert" className="rounded border border-red-300 p-2 text-xs text-red-500">{unavailableSelection}</p>}

      <section className="min-w-0 space-y-2" aria-labelledby="custom-source-list-title">
        <div className="flex items-center justify-between gap-2">
          <h4 id="custom-source-list-title" className="font-semibold">已配置来源（{sources.length}）</h4>
          <span className="text-xs text-ink-muted">可同时启用多家</span>
        </div>
        {sources.length === 0 ? (
          <p className="rounded border border-dashed border-terminal-border p-3 text-xs leading-5 text-ink-muted">
            暂无来源。添加 API 后，可单独测试、启用或选择到图表。
          </p>
        ) : (
          <ul className="space-y-2">
            {sources.map((source) => {
              const card = getCustomDataSourceCardModel(source, chartSymbol);
              const checked = health[source.id];
              const busy = busySourceIds.has(source.id) || (formBusy && draft.id === source.id);
              return (
                <li key={source.id} className="min-w-0 rounded border border-terminal-border bg-terminal-panel p-3">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <strong className="block break-words">{source.name}</strong>
                      <span className="block break-all text-xs text-ink-muted">商品：{source.symbol}</span>
                      <span className="block break-all text-xs text-ink-muted">主机：{card.endpointHost}</span>
                      <span className="mt-1 block text-xs">
                        {card.enabled ? "已启用配置" : "已断开"}
                        {card.enabled && <span className="text-ink-muted"> · {checked ? ({connecting:"请求中",connected:"最近请求成功",error:"最近请求失败",disconnected:"暂无订阅"}[checked.status]) : "尚未请求"}</span>}
                      </span>
                      {checked && <span className="block text-xs text-ink-muted">最近检查：{new Date(checked.checkedAt).toLocaleTimeString()}{checked.error ? ` · ${checked.error}` : ""}</span>}
                    </div>
                    {card.chartSelected && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-brand/15 px-2 py-1 text-xs text-brand">
                        <Check size={13} aria-hidden="true" />图表正在使用
                      </span>
                    )}
                  </div>
                  {card.chartSelected && !card.enabled && <p role="alert" className="mt-2 text-xs text-red-500">此图表来源已断开，当前没有可用替代来源。请先连接来源再选择到图表。</p>}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <button type="button" disabled={busy || formBusy} onClick={() => startEdit(source)} className="rounded border border-terminal-border px-2 py-1.5 disabled:opacity-50">编辑</button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void connectSource(source)}
                      className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 disabled:opacity-50"
                    >
                      <PlugZap size={13} aria-hidden="true" />{busy ? "正在连接…" : "测试并启用"}
                    </button>
                    <button type="button" disabled={busy || !source.enabled} onClick={() => disconnectSource(source)} className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 disabled:opacity-50">
                      <Plug size={13} aria-hidden="true" />断开
                    </button>
                    <button type="button" onClick={() => selectForChart(source)} className="rounded border border-terminal-border px-2 py-1.5">选择到图表</button>
                    <button type="button" disabled={busy} onClick={() => deleteSource(source)} className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 text-red-400 disabled:opacity-50">
                      <Trash2 size={13} aria-hidden="true" />删除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {formMode && (
        <section className="min-w-0 rounded border border-terminal-border p-3" aria-labelledby="custom-source-form-title">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 id="custom-source-form-title" className="font-semibold">{formMode === "new" ? "新增行情源" : "编辑行情源"}</h4>
            <button
              type="button"
              aria-label="取消编辑"
              disabled={formBusy}
              onClick={() => { formGeneration.current += 1; setFormMode(null); setMessage(""); }}
              className="rounded p-1 text-ink-muted hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="min-w-0">名称
              <input aria-label="数据源名称" value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} className="mt-1 w-full min-w-0 rounded border border-terminal-border bg-terminal-panel p-2" />
            </label>
            <label className="min-w-0">API 地址
              <input aria-label="行情API地址" placeholder="https://example.com/market-data" value={draft.endpoint} onChange={(event) => updateDraft("endpoint", event.target.value)} className="mt-1 w-full min-w-0 rounded border border-terminal-border bg-terminal-panel p-2" />
            </label>
            <label className="min-w-0">API 商品代码
              <input aria-label="API商品代码" value={draft.symbol} onChange={(event) => updateDraft("symbol", event.target.value)} className="mt-1 w-full min-w-0 rounded border border-terminal-border bg-terminal-panel p-2" />
            </label>
            <label className="min-w-0">价格小数位
              <input aria-label="API价格小数位" type="number" min="0" max="10" value={draft.pricePrecision} onChange={(event) => updateDraft("pricePrecision", event.target.value)} className="mt-1 w-full min-w-0 rounded border border-terminal-border bg-terminal-panel p-2" />
            </label>
            <label className="min-w-0 sm:col-span-2">Bearer 密钥（可选）
              <input aria-label="API密钥" type="password" autoComplete="new-password" value={draft.token} onChange={(event) => updateDraft("token", event.target.value)} className="mt-1 w-full min-w-0 rounded border border-terminal-border bg-terminal-panel p-2" />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={formBusy} onClick={() => void testDraft()} className="rounded border border-terminal-border px-3 py-2 disabled:opacity-50">测试连接</button>
            <button type="button" disabled={formBusy} onClick={() => void saveDraftAndEnable()} className="rounded bg-brand px-3 py-2 text-white disabled:opacity-50">
              {formBusy ? "正在请求行情…" : "验证并保存启用"}
            </button>
          </div>
        </section>
      )}

      <p role="status" aria-live="polite" className="break-words text-xs leading-5">{message}</p>

      <details className="min-w-0">
        <summary className="cursor-pointer font-semibold">API 协议与示例</summary>
        <p className="my-2 break-words text-xs leading-5">
          GET 查询参数：symbol、timeframe（如 1m/5m）、limit、before（可选，Unix 秒）。返回 candles 数组，time 为 Unix 秒；quote.timestamp 为毫秒。HTTPS 公网目标，不允许重定向。
        </p>
        <pre className="max-w-full overflow-auto rounded bg-terminal-panel p-2 text-xs">{SAMPLE_PAYLOAD}</pre>
      </details>

      <section className="min-w-0 space-y-2 border-t border-terminal-border pt-3 text-xs leading-5">
        <h4 className="text-[13px] font-semibold">价格轴功能与数据要求</h4>
        <p>名称、最新价、价格线、倒计时、无重叠：商品信息与 OHLC K 线即可。</p>
        <p>前一日收盘价标签/线：quote.prevClose。</p>
        <p>高低价标签/线：quote.high、quote.low（由数据源定义日内统计区间）。</p>
        <p>Bid/Ask 标签/线：quote.bid、quote.ask。</p>
        <p>盘前/盘后/夜间：当前软件尚无分时段价格模型，普通报价不会启用。</p>
        <p>指标名称/值：现有本地指标支持；外部财务数据尚未接入。</p>
      </section>
    </div>
  );
}
