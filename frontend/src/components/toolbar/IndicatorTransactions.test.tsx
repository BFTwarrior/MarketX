import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { editingIndicatorIdAtom, indicatorsAtom } from "@/store/chartStore";
import { loadIndicatorDefinition, loadIndicatorCatalog } from "@/services/indicatorDefinitions";
import { listIndicatorStore } from "@/services/api/resources/pineScriptsApi";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { IndicatorSettingsDialog } from "./IndicatorSettingsDialog";
import { IndicatorMenu } from "./IndicatorMenu";

vi.mock("@/services/indicatorDefinitions", async (original) => ({
  ...await original<typeof import("@/services/indicatorDefinitions")>(),
  loadIndicatorDefinition: vi.fn(),
  loadIndicatorCatalog: vi.fn(),
}));
vi.mock("@/services/api/resources/pineScriptsApi", async (original) => ({
  ...await original<typeof import("@/services/api/resources/pineScriptsApi")>(),
  listIndicatorStore: vi.fn(),
}));

const config = {
  id: "alpha", type: "CUSTOM", name: "Alpha", visible: true,
  inputValues: { length: 21 }, styleValues: { color: "#2962ff" },
};
const definition: IndicatorRuntimeDefinition = {
  type: config.type, name: config.name, overlay: true, styles: [],
  inputs: [{ key: "length", kind: "int", title: "Period", defaultValue: 14 }],
  requiresHistoryContext: false, sourceAvailable: true,
};

function mount(settings = false) {
  const store = createStore();
  store.set(indicatorsAtom, [config]);
  if (settings) store.set(editingIndicatorIdAtom, config.id);
  const view = render(
    <Provider store={store}>
      {settings ? <IndicatorSettingsDialog /> : <IndicatorMenu />}
    </Provider>,
  );
  return { store, container: view.container };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  localStorage.clear();
});

it("preserves stored inputs and styles when the definition is unavailable", async () => {
  vi.mocked(loadIndicatorDefinition).mockRejectedValue(new Error("offline"));
  const { store } = mount(true);
  const dialog = await screen.findByRole("dialog");
  const save = dialog.querySelectorAll("footer button")[2];
  fireEvent.click(save);
  expect(store.get(indicatorsAtom)).toEqual([config]);
  expect(save).toHaveProperty("disabled", true);
  expect(within(dialog).getByRole("alert")).toBeDefined();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(store.get(editingIndicatorIdAtom)).toBeNull();
});

it("commits the edited input only on confirmation", async () => {
  vi.mocked(loadIndicatorDefinition).mockResolvedValue(definition);
  const { store } = mount(true);
  const dialog = await screen.findByRole("dialog");
  const field = await screen.findByDisplayValue("21");
  fireEvent.change(field, { target: { value: "27" } });
  expect(store.get(indicatorsAtom)[0].inputValues).toEqual({ length: 21 });
  fireEvent.click(dialog.querySelectorAll("footer button")[2]);
  expect(store.get(indicatorsAtom)[0].inputValues).toEqual({ length: 27 });
  expect(store.get(editingIndicatorIdAtom)).toBeNull();
});

it("filters catalog rows without issuing a second catalog request", async () => {
  vi.mocked(loadIndicatorCatalog).mockResolvedValue([definition, { ...definition, type: "B", name: "Beta" }]);
  const { container } = mount();
  fireEvent.click(container.querySelector('[data-toolbar-control="indicators"]')!);
  const search = await screen.findByRole("textbox");
  await screen.findByText("Beta");
  fireEvent.change(search, { target: { value: "alp" } });
  expect(screen.queryByText("Beta")).toBeNull();
  expect(screen.getByText("Alpha")).toBeDefined();
  expect(loadIndicatorCatalog).toHaveBeenCalledTimes(1);
});

it("saves active inputs as a template and reapplies them as a new instance", async () => {
  vi.mocked(loadIndicatorCatalog).mockResolvedValue([]);
  const { store, container } = mount();
  fireEvent.click(container.querySelector('[data-toolbar-control="indicators-caret"]')!);
  const panel = await screen.findByRole("dialog");
  fireEvent.click(panel.querySelectorAll("button")[1]);
  fireEvent.change(within(panel).getByRole("textbox"), { target: { value: "Session" } });
  fireEvent.submit(panel.querySelector("form")!);
  act(() => store.set(indicatorsAtom, []));
  fireEvent.click(await screen.findByText("Session"));
  const indicators = store.get(indicatorsAtom);
  expect(indicators).toHaveLength(1);
  expect(indicators[0].id).not.toBe(config.id);
  expect(indicators[0].inputValues).toEqual(config.inputValues);
});

it("ignores late featured results after changing the query", async () => {
  vi.mocked(loadIndicatorCatalog).mockResolvedValue([]);
  const first = Promise.withResolvers<Awaited<ReturnType<typeof listIndicatorStore>>>();
  vi.mocked(listIndicatorStore).mockReturnValueOnce(first.promise).mockResolvedValueOnce([]);
  const { container } = mount();
  fireEvent.click(container.querySelector('[data-toolbar-control="indicators"]')!);
  const dialog = await screen.findByRole("dialog");
  const buttons = dialog.querySelectorAll("aside button");
  fireEvent.click(buttons[buttons.length - 1]);
  await waitFor(() => expect(listIndicatorStore).toHaveBeenCalledTimes(1));
  fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "new" } });
  await waitFor(() => expect(listIndicatorStore).toHaveBeenCalledWith("new"));
  await act(async () => first.reject(new Error("stale result")));
  expect(screen.queryByText("stale result")).toBeNull();
});
