import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { appLanguageAtom } from "@/store/localeStore";
import type { AppLanguage } from "@/i18n/localization";
import { ObjectTreeToolbar } from "./ObjectTreeToolbar";

afterEach(cleanup);

function setup(language: AppLanguage = "zh", overrides: Partial<ComponentProps<typeof ObjectTreeToolbar>> = {}) {
  const store = createStore();
  store.set(appLanguageAtom, language);
  const props: ComponentProps<typeof ObjectTreeToolbar> = {
    canGroup: true,
    canUngroup: true,
    canCopy: true,
    selectedCount: 1,
    drawingCount: 1,
    targets: [
      { id: "chart-2", label: "Target chart", disabled: false },
      { id: "chart-3", label: "Unavailable chart", disabled: true },
    ],
    onGroup: vi.fn(),
    onClone: vi.fn(),
    onCopy: vi.fn(),
    onTransfer: vi.fn(),
    onLock: vi.fn(),
    onHide: vi.fn(),
    onDelete: vi.fn(),
    onUngroup: vi.fn(),
    ...overrides,
  };
  const view = render(<Provider store={store}><ObjectTreeToolbar {...props} /></Provider>);
  return { ...view, props };
}

describe("ObjectTreeToolbar", () => {
  it("keeps menus mutually exclusive and closes on outside pointer and Escape", () => {
    setup();
    const copy = screen.getByRole("button", { name: "复制" });
    const move = screen.getByRole("button", { name: "移动到图表" });
    const manage = screen.getByRole("button", { name: "管理所有绘图" });

    fireEvent.click(copy);
    expect(copy.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Target chart" })).toBeTruthy();

    fireEvent.click(move);
    expect(copy.getAttribute("aria-expanded")).toBe("false");
    expect(move.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("button", { name: "Target chart" })).toHaveLength(1);

    fireEvent.click(manage);
    expect(move.getAttribute("aria-expanded")).toBe("false");
    expect(manage.getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("button", { name: "Target chart" })).toBeNull();
    expect(screen.getByRole("button", { name: "锁定所选项" })).toBeTruthy();

    fireEvent.pointerDown(document.body);
    expect(manage.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(copy);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(copy.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(move);
    fireEvent.click(move);
    expect(move.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes after actions while preserving callbacks and disabled targets", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    const unavailable = screen.getByRole("button", { name: "Unavailable chart" }) as HTMLButtonElement;
    expect(unavailable.disabled).toBe(true);
    expect(unavailable.className).toContain("disabled:text-ink-faint");
    expect(unavailable.className).toContain("h-8");
    expect(unavailable.className).toContain("text-sm");
    fireEvent.click(unavailable);
    expect(props.onTransfer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Target chart" }));
    expect(props.onTransfer).toHaveBeenCalledWith("copy", "chart-2");
    expect(screen.queryByRole("button", { name: "Target chart" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "移动到图表" }));
    fireEvent.click(screen.getByRole("button", { name: "Target chart" }));
    expect(props.onTransfer).toHaveBeenCalledWith("move", "chart-2");
    expect(screen.queryByRole("button", { name: "Target chart" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    fireEvent.click(screen.getAllByRole("button", { name: "复制" })[1]);
    expect(props.onCopy).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button", { name: "复制" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "管理所有绘图" }));
    fireEvent.click(screen.getByRole("button", { name: "锁定所选项" }));
    expect(props.onLock).toHaveBeenCalledWith({ kind: "selected" });
    expect(screen.queryByRole("button", { name: "锁定所选项" })).toBeNull();
  });

  it("uses 38px controls, 8px outer padding and a right-aligned theme-aware popup", () => {
    const { container } = setup();
    const toolbar = container.firstElementChild as HTMLElement;
    expect(toolbar.className).toContain("px-2");
    for (const button of Array.from(toolbar.querySelectorAll("button"))) {
      expect(button.className).toContain("h-[38px]");
      expect(button.className).toContain("w-[38px]");
    }
    fireEvent.click(screen.getByRole("button", { name: "移动到图表" }));
    const popup = screen.getByRole("button", { name: "Target chart" }).parentElement as HTMLElement;
    expect(popup.className).toContain("right-2");
    expect(popup.className).toContain("max-w-[calc(100vw-16px)]");
    expect(popup.className).toContain("bg-terminal-panel-2");
    expect(popup.className).toContain("border-terminal-border");
  });

  it.each([
    ["en", "Move to chart"],
    ["zh", "移动到图表"],
    ["zh-TW", "移動到圖表"],
    ["ja", "チャートに移動"],
    ["vi", "Chuyển đến biểu đồ"],
    ["ko", "차트로 이동"],
  ] as const)("localizes the move title for %s", (language, label) => {
    setup(language);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });

  it("keeps unavailable operations disabled", () => {
    const { props } = setup("zh", { selectedCount: 0, drawingCount: 0, canGroup: false, canUngroup: false, canCopy: false });
    expect((screen.getByRole("button", { name: "移动到图表" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "管理所有绘图" }));
    const lock = screen.getByRole("button", { name: "锁定所选项" }) as HTMLButtonElement;
    expect(lock.disabled).toBe(true);
    fireEvent.click(lock);
    expect(props.onLock).not.toHaveBeenCalled();
  });
});
