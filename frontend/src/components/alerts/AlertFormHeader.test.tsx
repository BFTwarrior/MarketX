import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translateLegacyCopy } from "@/i18n/documentLocalization";
import { AlertFormHeader } from "./AlertFormHeader";

afterEach(cleanup);

describe("alert form header", () => {
  it.each(["en", "zh", "zh-TW", "ja", "vi", "ko"] as const)(
    "keeps the pop-out action disabled and named in %s",
    (language) => {
      const copy = (text: string) => translateLegacyCopy(language, text);
      const onClose = vi.fn();
      const onSymbolChange = vi.fn();
      render(
        <AlertFormHeader
          mode="create"
          symbol="BINANCE:BTCUSDT"
          sortedSymbols={["BINANCE:BTCUSDT", "BINANCE:ETHUSDT"]}
          copy={copy}
          onSymbolChange={onSymbolChange}
          onClose={onClose}
        />,
      );

      const popout = screen.getByTestId("alert-popout") as HTMLButtonElement;
      expect(popout.disabled).toBe(true);
      expect(popout.getAttribute("aria-label")).toBe(copy("Pop out alert"));
      expect(popout.getAttribute("title")).toBeNull();
      expect(popout.className).toContain("text-ink-faint");
      expect(popout.className).not.toContain("hover:");
      expect(popout.querySelector("svg")).not.toBeNull();
      fireEvent.click(popout);
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.change(screen.getByTestId("alert-symbol-select"), {
        target: { value: "BINANCE:ETHUSDT" },
      });
      expect(onSymbolChange).toHaveBeenCalledWith("BINANCE:ETHUSDT");
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(onClose).toHaveBeenCalledOnce();
    },
  );

  it("keeps the edit symbol disabled", () => {
    render(
      <AlertFormHeader
        mode="edit"
        symbol="BINANCE:BTCUSDT"
        sortedSymbols={["BINANCE:BTCUSDT"]}
        copy={(text) => text}
        onSymbolChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect((screen.getByTestId("alert-symbol-select") as HTMLSelectElement).disabled).toBe(true);
  });
});
