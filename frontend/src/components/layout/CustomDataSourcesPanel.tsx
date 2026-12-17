"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { Check, CirclePlus, Plug, PlugZap, Trash2, X } from "lucide-react";
import { marketSymbolsAtom } from "@/store/marketSymbolStore";
import { getAllMarketSymbols } from "@/services/market-data/symbols";
import { hydrateCustomSources, subscribeCustomSources } from "@/services/market-data/customDataSources";
import { getCustomDataSourceCardModel } from "./customDataSourcesPanelModel";
import { draftActions, sourceActions, useSourceEditor, type SourceEditor } from "./useSourceEditor";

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

function SourceList({ editor }: { editor: SourceEditor }) {
  const { backendSession, sources, chartSymbol, health, busySourceIds, formBusy, draft, startEdit } = editor;
  const { connectSource, disconnectSource, deleteSource, selectForChart } = sourceActions(editor);
  return (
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
                  <button type="button" disabled={busy || formBusy} onClick={() => startEdit(source)} className="rounded border border-terminal-border px-2 py-1.5 disabled:text-ink-faint">编辑</button>
                  <button
                    type="button"
                    disabled={busy || !backendSession}
                    onClick={() => void connectSource(source)}
                    className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 disabled:text-ink-faint"
                  >
                    <PlugZap size={13} aria-hidden="true" />{busy ? "正在连接…" : "测试并启用"}
                  </button>
                  <button type="button" disabled={busy || !source.enabled || !backendSession} onClick={() => disconnectSource(source)} className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 disabled:text-ink-faint">
                    <Plug size={13} aria-hidden="true" />断开
                  </button>
                  <button type="button" disabled={busy || !backendSession} onClick={() => selectForChart(source)} className="disabled:text-ink-faint rounded border border-terminal-border px-2 py-1.5">选择到图表</button>
                  <button type="button" disabled={busy} onClick={() => deleteSource(source)} className="inline-flex items-center gap-1 rounded border border-terminal-border px-2 py-1.5 text-red-400 disabled:text-ink-faint">
                    <Trash2 size={13} aria-hidden="true" />删除
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SourceForm({ editor }: { editor: SourceEditor }) {
  const { backendSession, formMode, formBusy, draft, formGeneration, setFormMode, setMessage, updateDraft } = editor;
  const { testDraft, saveDraftAndEnable } = draftActions(editor);
  return (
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
        <button type="button" disabled={formBusy || !backendSession} onClick={() => void testDraft()} className="rounded border border-terminal-border px-3 py-2 disabled:bg-terminal-hover disabled:text-ink-faint">测试连接</button>
        <button type="button" disabled={formBusy || !backendSession} onClick={() => void saveDraftAndEnable()} className="rounded bg-brand px-3 py-2 text-white disabled:bg-terminal-hover disabled:text-ink-faint">
          {formBusy ? "正在请求行情…" : "验证并保存启用"}
        </button>
      </div>
    </section>
  );
}

export function CustomDataSourcesPanel() {
  const editor = useSourceEditor();
  const { startNew, formBusy, unavailableSelection, formMode, message } = editor;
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

      <SourceList editor={editor} />
      {formMode && <SourceForm editor={editor} />}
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
