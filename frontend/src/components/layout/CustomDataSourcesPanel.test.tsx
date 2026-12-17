import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendSessionAtom } from "@/store/authStore";
import { CustomDataSourcesPanel } from "./CustomDataSourcesPanel";
import {
  getCustomSources,
  hydrateCustomSources,
  removeCustomSource,
  saveCustomSource,
} from "@/services/market-data/customDataSources";

const mocks = vi.hoisted(() => ({
  requestCustomData: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("@/services/market-data/customDataClient", () => ({
  requestCustomData: mocks.requestCustomData,
}));
vi.mock("@/services/market-data/MarketDataService", () => ({
  getMarketDataService: () => ({ unsubscribe: mocks.unsubscribe }),
}));

const store = getDefaultStore();
const source = {
  id: "behavior-feed",
  name: "Behavior Feed",
  endpoint: "https://market.example.org/v1/quotes",
  symbol: "ABC",
  pricePrecision: 2,
  enabled: true,
};
const response = {
  candles: [{ time: 1, open: 1, high: 2, low: 1, close: 2, volume: 1 }],
};

function sourceCard() {
  return within(screen.getByText("Behavior Feed").closest("li") as HTMLElement);
}

beforeEach(() => {
  localStorage.clear();
  hydrateCustomSources();
  removeCustomSource(source.id);
  saveCustomSource(source, "");
  store.set(backendSessionAtom, false);
  mocks.requestCustomData.mockReset().mockResolvedValue(response);
  mocks.unsubscribe.mockReset();
});

afterEach(() => {
  cleanup();
  store.set(backendSessionAtom, false);
  removeCustomSource(source.id);
  localStorage.clear();
});

describe("CustomDataSourcesPanel backend session controls", () => {
  it("keeps request controls disabled in preview while editing and deleting stay available", () => {
    render(<CustomDataSourcesPanel />);
    const card = sourceCard();
    const connect = card.getByRole("button", { name: "测试并启用" }) as HTMLButtonElement;
    const disconnect = card.getByRole("button", { name: "断开" }) as HTMLButtonElement;
    const select = card.getByRole("button", { name: "选择到图表" }) as HTMLButtonElement;
    expect(connect.disabled).toBe(true);
    expect(disconnect.disabled).toBe(true);
    expect(select.disabled).toBe(true);
    expect(connect.hasAttribute("title")).toBe(false);
    connect.focus();
    expect(document.activeElement).not.toBe(connect);
    fireEvent.click(connect);
    fireEvent.keyDown(connect, { key: "Enter" });
    fireEvent.click(select);
    expect(mocks.requestCustomData).not.toHaveBeenCalled();

    fireEvent.click(card.getByRole("button", { name: "编辑" }));
    expect((screen.getByLabelText("行情API地址") as HTMLInputElement).disabled).toBe(false);
    const testDraft = screen.getByRole("button", { name: "测试连接" }) as HTMLButtonElement;
    const saveDraft = screen.getByRole("button", { name: "验证并保存启用" }) as HTMLButtonElement;
    expect(testDraft.disabled).toBe(true);
    expect(saveDraft.disabled).toBe(true);
    expect(testDraft.hasAttribute("title")).toBe(false);
    fireEvent.click(testDraft);
    fireEvent.click(saveDraft);
    expect(mocks.requestCustomData).not.toHaveBeenCalled();

    fireEvent.click(card.getByRole("button", { name: "删除" }));
    expect(getCustomSources().some((item) => item.id === source.id)).toBe(false);
  });

  it("does not apply a pending response to a later backend session", async () => {
    let finish!: (value: typeof response) => void;
    mocks.requestCustomData.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    store.set(backendSessionAtom, true);
    render(<CustomDataSourcesPanel />);
    fireEvent.click(sourceCard().getByRole("button", { name: "编辑" }));
    fireEvent.change(screen.getByLabelText("数据源名称"), { target: { value: "Changed feed" } });
    fireEvent.click(screen.getByRole("button", { name: "验证并保存启用" }));
    expect(mocks.requestCustomData).toHaveBeenCalledTimes(1);
    act(() => store.set(backendSessionAtom, false));
    act(() => store.set(backendSessionAtom, true));
    await act(async () => finish(response));
    expect(getCustomSources().find(item => item.id === source.id)?.name).toBe(source.name);
  });

  it("keeps request and chart-selection controls available with a backend session", async () => {
    store.set(backendSessionAtom, true);
    render(<CustomDataSourcesPanel />);
    const card = sourceCard();
    const connect = card.getByRole("button", { name: "测试并启用" }) as HTMLButtonElement;
    const select = card.getByRole("button", { name: "选择到图表" }) as HTMLButtonElement;
    expect(connect.disabled).toBe(false);
    expect(select.disabled).toBe(false);
    fireEvent.click(connect);
    expect(mocks.requestCustomData).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(connect.disabled).toBe(false));

    fireEvent.click(card.getByRole("button", { name: "编辑" }));
    const testDraft = screen.getByRole("button", { name: "测试连接" }) as HTMLButtonElement;
    const saveDraft = screen.getByRole("button", { name: "验证并保存启用" }) as HTMLButtonElement;
    expect(testDraft.disabled).toBe(false);
    expect(saveDraft.disabled).toBe(false);
    fireEvent.click(testDraft);
    expect(mocks.requestCustomData).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(saveDraft.disabled).toBe(false));
    fireEvent.click(saveDraft);
    expect(mocks.requestCustomData).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(screen.queryByLabelText("行情API地址")).toBeNull());
  });
});
