import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./ViteTerminal", () => ({
  ViteTerminal: () => <main data-testid="terminal-mount" />,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("Vite terminal entry", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.documentElement.classList.remove("theme-light", "theme-dark");
  });

  it("mounts the Vite terminal path with the light X theme", async () => {
    await act(async () => {
      root.render(<App />);
    });

    expect(container.querySelector("[data-testid='terminal-mount']")).not.toBeNull();
    expect(document.documentElement.classList.contains("theme-light")).toBe(true);
  });
});
