import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translateDocumentText, translateLegacyCopy } from "./documentLocalization";

describe("EA guide copy migration", () => {
  it("accepts the current guide inputs and translates both languages", () => {
    const cases = [
      ["Hướng dẫn cài MarketXExecutionEA", "MarketXExecutionEA setup guide", "MarketXExecutionEA 安装指南"],
      ["Tải MarketXExecutionEA.ex5", "Download MarketXExecutionEA.ex5", "下载 MarketXExecutionEA.ex5"],
      ["Kéo MarketXExecutionEA vào đúng một chart trong terminal.", "Attach MarketXExecutionEA to exactly one chart in the terminal.", "将 MarketXExecutionEA 拖到终端中的一个图表上。"],
    ];
    for (const [source, english, chinese] of cases) {
      expect(translateDocumentText("en", source)).toBe(english);
      expect(translateDocumentText("zh", source)).toBe(chinese);
      expect(translateDocumentText("vi", source)).toBe(source);
    }
  });

  it("continues to translate the inputs in the existing guide component", () => {
    const source = readFileSync("src/components/trade/Mt5EaSetupGuide.tsx", "utf8");
    const title = source.match(/title="(Hướng dẫn cài [^"]+ExecutionEA)"/)?.[1];
    const download = source.match(/(Tải [A-Za-z0-9]+ExecutionEA\.ex5)/)?.[1];
    const attach = source.match(/(Kéo [A-Za-z0-9]+ExecutionEA vào đúng một chart trong terminal\.)/)?.[1];
    expect(title).toBeDefined();
    expect(download).toBeDefined();
    expect(attach).toBeDefined();
    for (const input of [title!, download!, attach!]) {
      expect(translateDocumentText("en", input)).toContain("MarketXExecutionEA");
      expect(translateLegacyCopy("en", input)).toContain("MarketXExecutionEA");
      expect(translateLegacyCopy("zh", input)).toContain("MarketXExecutionEA");
      expect(translateDocumentText("zh", input)).toContain("MarketXExecutionEA");
      expect(translateDocumentText("vi", input)).toContain("MarketXExecutionEA");
    }
  });

  it("leaves unrelated text and whitespace intact", () => {
    const source = "  unrelated user text  ";
    expect(translateDocumentText("en", source)).toBe(source);
    expect(translateDocumentText("en", "   ")).toBe("   ");
  });
});
