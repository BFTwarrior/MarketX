import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SymbolLogo } from "./SymbolLogo";

vi.mock("@/services/market-data/symbols", () => ({
  getMarketSymbol: (id: string) => ({
    id,
    assetClass: "crypto",
    base: id,
  }),
}));

afterEach(cleanup);

it("attempts the new symbol image after the previous image fails", () => {
  const { rerender } = render(<SymbolLogo id="AAA" />);
  fireEvent.error(screen.getByRole("img", { name: "AAA" }));
  expect(screen.queryByRole("img", { name: "AAA" })).toBeNull();

  rerender(<SymbolLogo id="BBB" />);
  expect(screen.getByRole("img", { name: "BBB" })).not.toBeNull();
});
