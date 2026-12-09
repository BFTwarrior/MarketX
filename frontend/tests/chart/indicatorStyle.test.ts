import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  indicatorResultValueText,
} from "../../src/services/indicatorStyle";

describe("indicator style output flags", () => {
  it("keeps hidden helper segments out of the status line", () => {
    const text = indicatorResultValueText({
      id: "better-rsi",
      series: [
        {
          key: "RSI",
          color: "#fff",
          type: "line",
          data: [
            { time: 1, value: 45 },
            { time: 2, value: 55 },
          ],
        },
        {
          key: "Oversold color:1",
          color: "#ef4444",
          type: "line",
          statusLineVisible: false,
          data: [
            { time: 1, value: 25 },
            { time: 2, value: 20 },
          ],
        },
      ],
    });

    assert.equal(text, "55");
  });

  it("excludes bandFill series, respects precision, and follows crosshair timestamps", () => {
    const result = {
      id: "fx-bb",
      series: [
        {
          key: "Basis",
          color: "#2962ff",
          type: "line" as const,
          precision: 4,
          data: [
            { time: 100, value: 1.0854 },
            { time: 200, value: 1.091 },
          ],
        },
        {
          key: "Background",
          color: "rgba(33, 150, 243, 0.05)",
          type: "bandFill" as const,
          data: [
            { time: 100, value: 1.1, lowerValue: 1.07 },
            { time: 200, value: 1.11, lowerValue: 1.08 },
          ],
        },
      ],
    };

    assert.equal(indicatorResultValueText(result, 100, 2), "1.0854");
    assert.equal(indicatorResultValueText(result, null, 2), "1.091");
  });
});
