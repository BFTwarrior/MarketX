import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { IndicatorMenu } from "./IndicatorMenu";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function mountMenu() {
  const fetch = vi.fn(() => Promise.reject(new Error("Unexpected backend request")));
  vi.stubGlobal("fetch", fetch);
  const view = render(<Provider store={createStore()}><IndicatorMenu /></Provider>);
  const trigger = view.container.querySelector<HTMLButtonElement>('[data-toolbar-control="indicators"]')!;
  const caret = view.container.querySelector<HTMLButtonElement>('[data-toolbar-control="indicators-caret"]')!;
  return { fetch, trigger, caret };
}

it("opens the indicator browser offline and restores focus on Escape", async () => {
  const { trigger, fetch } = mountMenu();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  const input = await screen.findByRole("textbox", {}, { timeout: 4000 });
  expect(await screen.findByText("This feature requires a backend connection.")).toBeDefined();
  input.focus();
  fireEvent.change(input, { target: { value: "test" } });
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the quick template tab selected on reopen", async () => {
  const { caret } = mountMenu();
  fireEvent.click(caret);
  const panel = await screen.findByRole("dialog");
  const tabs = panel.querySelectorAll("button");
  fireEvent.click(tabs[1]);
  const selectedClass = tabs[1].className;
  expect(selectedClass).not.toEqual(tabs[0].className);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(caret);
  expect(screen.getByRole("dialog").querySelectorAll("button")[1].className).toBe(selectedClass);
});
