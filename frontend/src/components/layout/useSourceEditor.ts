"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { setSymbolAtom, symbolAtom, timeframeAtom } from "@/store/chartStore";
import { backendSessionAtom } from "@/store/authStore";
import { getAllMarketSymbols } from "@/services/market-data/symbols";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { requestCustomData } from "@/services/market-data/customDataClient";
import {
  getCustomSourceHealth, subscribeCustomSourceHealth, setCustomSourceHealth,
  type CustomSourceHealth,
} from "@/services/market-data/customSourceHealth";
import {
  customSourceSymbol, getCustomSources, getCustomToken, getCustomSourceRevision,
  hydrateCustomSources, removeCustomSource, saveCustomSource, subscribeCustomSources,
  validateCustomSource, type CustomDataSource,
} from "@/services/market-data/customDataSources";
import { createCustomDataSourceDraft, customSourceFallback, type CustomDataSourceDraft } from "./customDataSourcesPanelModel";

const EMPTY: readonly CustomDataSource[] = [];
const EMPTY_HEALTH: Readonly<Record<string, CustomSourceHealth>> = {};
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

export function useSourceEditor() {
  const store = useStore();
  const backendSession = useAtomValue(backendSessionAtom);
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
  const sessionGeneration = useRef(0);
  useEffect(() => {
    hydrateCustomSources();
    alive.current = true;
    const stopListening = store.sub(backendSessionAtom, () => {
      formGeneration.current += 1;
      sessionGeneration.current += 1;
    });
    return () => {
      stopListening();
      alive.current = false;
      formGeneration.current += 1;
    };
  }, [store]);
  const connected = () => store.get(backendSessionAtom);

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

  return {
    backendSession, sources, health, chartSymbol, timeframe, setSymbol, draft, setDraft,
    formMode, setFormMode, message, setMessage, formBusy, setFormBusy, unavailableSelection,
    setUnavailableSelection, sessionGeneration, busySourceIds, setBusySourceIds, alive, formGeneration, updateDraft,
    startNew, startEdit, fallbackFrom, sourceIdForDraft, connected,
  };
}

export type SourceEditor = ReturnType<typeof useSourceEditor>;

export function draftActions(editor: SourceEditor) {
  const {
    connected, sources, chartSymbol, timeframe, setSymbol, draft, setDraft, setFormMode,
    setMessage, setFormBusy, alive, formGeneration, fallbackFrom, sourceIdForDraft,
  } = editor;
  const testDraft = async () => {
    const generation = formGeneration.current;
    if (!connected()) return;
    setFormBusy(true);
    setMessage("");
    try {
      const source = sourceDraftToModel(draft, sourceIdForDraft());
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, draft.token);
      if (!alive.current || generation !== formGeneration.current || !connected()) return;
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
      setMessage(`测试成功：${result.candles.length} 根 K 线；quote：${result.quote ? "已返回" : "未返回"}。来源配置未更改。`);
    } catch (error) {
      if (!alive.current || generation !== formGeneration.current || !connected()) return;
      setMessage(error instanceof Error ? error.message : "连接测试失败");
    } finally {
      setFormBusy(false);
    }
  };

  const saveDraftAndEnable = async () => {
    if (!connected()) return;
    const generation = formGeneration.current;
    setFormBusy(true);
    setMessage("");
    try {
      const source = sourceDraftToModel(draft, sourceIdForDraft());
      const revision = getCustomSourceRevision(source.id);
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, draft.token);
      if (!alive.current || generation !== formGeneration.current || !connected()) return;
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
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
      if (!alive.current || generation !== formGeneration.current || !connected()) return;
      setMessage(error instanceof Error ? error.message : "连接失败；来源配置未更改");
    } finally {
      setFormBusy(false);
    }
  };

  return { testDraft, saveDraftAndEnable };
}

export function sourceActions(editor: SourceEditor) {
  const {
    connected, setBusySourceIds, setMessage, timeframe, alive, sessionGeneration, fallbackFrom,
    setSymbol, setUnavailableSelection,
  } = editor;
  const connectSource = async (source: CustomDataSource) => {
    if (!connected()) return;
    const generation = sessionGeneration.current;
    const revision = getCustomSourceRevision(source.id);
    setBusySourceIds((previous) => new Set(previous).add(source.id));
    setMessage("");
    try {
      const result = await requestCustomData(source, timeframe, 1500, undefined, undefined, getCustomToken(source.id));
      if (!alive.current || generation !== sessionGeneration.current || !connected()) return;
      if (!result.candles.length) throw new Error("API 没有返回 candles，无法绘制图表");
      saveCustomSource({ ...source, enabled: true }, getCustomToken(source.id), revision);
      setCustomSourceHealth(source.id,"connected");
      setMessage(`已启用 ${source.name}。启用状态仅表示配置已开启，不代表接口实时可用。`);
    } catch (error) {
      if (!alive.current || generation !== sessionGeneration.current || !connected()) return;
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
    if (!connected()) return;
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
    if (!connected()) return;
    if (!source.enabled) {
      setMessage("请先连接并启用此来源，再选择到图表。");
      return;
    }
    setSymbol(customSourceSymbol(source));
    setUnavailableSelection("");
    setMessage(`图表正在使用 ${source.name}。其他已启用来源继续保留。`);
  };

  return { connectSource, disconnectSource, deleteSource, selectForChart };
}
