import assert from "node:assert/strict";
import test from "node:test";
import {
  EN_UI_COPY,
  translateDocumentText,
  VI_UI_COPY,
  ZH_UI_COPY,
  ZH_LEGACY_VI_SOURCE_COPY,
} from "../../src/i18n/documentLocalization";
import {
  drawingGroupName,
  drawingSectionName,
  drawingSyncModeText,
  drawingToolName,
  translate,
  TRANSLATION_KEYS,
  VI_DRAWING_TOOL_NAMES,
  type AppLanguage,
  type TranslationKey,
} from "../../src/i18n/localization";
import {
  DRAWING_TOOL_GROUPS,
  DRAWING_TOOL_MANIFEST,
} from "../../src/types/drawingToolManifest";
import { detectBrowserLanguage } from "../../src/i18n/localization";

test("browser language detection supports Simplified Chinese and preserves existing locales", () => {
  assert.equal(detectBrowserLanguage("zh-CN"), "zh");
  assert.equal(detectBrowserLanguage("zh-Hant"), "zh-TW");
  assert.equal(detectBrowserLanguage("zh-HK"), "zh-TW");
  assert.equal(detectBrowserLanguage("zh-MO"), "zh-TW");
  assert.equal(detectBrowserLanguage("vi-VN"), "vi");
  assert.equal(detectBrowserLanguage("en-US"), "en");
  assert.equal(detectBrowserLanguage(undefined), "en");
});

test("all drawing tools and groups have a Vietnamese display name", () => {
  for (const entry of DRAWING_TOOL_MANIFEST) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(VI_DRAWING_TOOL_NAMES, entry.id),
      entry.id,
    );
    const localized = drawingToolName("vi", entry.id, entry.displayName);
    assert.ok(localized.trim(), entry.id);
  }
  for (const group of DRAWING_TOOL_GROUPS) {
    const localized = drawingGroupName("vi", group.id, group.label);
    assert.ok(localized.trim(), group.id);
    assert.notEqual(localized, group.label, group.id);
  }
});

test("Chinese labels for the audited tools match the TradingView menu names", () => {
  const expected = {
    long: "多头仓位",
    short: "空头仓位",
    forecast: "仓位预测",
    barsPattern: "K线形态",
    ghostFeed: "模拟K线",
    sector: "扇形",
    anchoredVWAP: "锚定VWAP",
    fixedVolumeProfile: "固定范围成交量分布图",
    anchoredVolumeProfile: "锚定成交量分布图",
    priceRange: "价格范围",
    dateRange: "日期范围",
    datePriceRange: "日期和价格范围",
  } as const;
  for (const [tool, label] of Object.entries(expected)) {
    assert.equal(
      drawingToolName("zh", tool as keyof typeof expected, ""),
      label,
      tool,
    );
  }
});

test("typed UI keys are complete in English and Vietnamese", () => {
  assert.equal(translate("en", "drawing.keepDrawing"), "Keep drawing");
  assert.equal(translate("vi", "drawing.keepDrawing"), "Liên tục vẽ");
  assert.equal(
    translate("vi", "drawing.removeConfirm", { count: 3 }),
    "Xóa tất cả 3 hình vẽ?",
  );
  assert.equal(translate("en", "alerts.clearAll"), "Clear all");
  assert.equal(translate("zh", "chartTasks.defaultName", { index: 1 }), "图表 1");
  assert.equal(translate("zh", "replayTiming.backendTitle"), "后端回放时间");
  assert.equal(translate("zh", "replayTiming.selectBar"), "选择K线");
  assert.equal(translate("zh", "replayTiming.selectDate"), "日期…");
  assert.equal(translate("zh", "replayTiming.randomBar"), "随机K线");
  assert.equal(
    translate("vi", "alerts.clearConfirm", { count: 4 }),
    "Xóa toàn bộ 4 cảnh báo đang hoạt động?",
  );
  assert.equal(
    translate("vi", "copier.oneShot.summary", {
      enabled: 2,
      eligible: 3,
    }),
    "2 đang bật · 3 đủ điều kiện",
  );
  assert.equal(
    translate("vi", "copier.continuous.sourceAuthority", {
      account: "FTMO Demo",
    }),
    "FTMO Demo là nguồn chuẩn cho mọi tài khoản nhận đã bật.",
  );
  assert.equal(
    translate("en", "copier.guide.title"),
    "Set up MT5 Copier safely",
  );
});

test("chart context menu labels localize while preserving symbol and price values", () => {
  const cases = [
    [
      "chartMenu.alert",
      { symbol: "BTCUSDT", price: "67,890.12" },
      "Create Alert for BTCUSDT at 67,890.12",
      "Tạo cảnh báo cho BTCUSDT tại 67,890.12",
      "在 67,890.12 为 BTCUSDT 创建警报",
    ],
    [
      "chartMenu.watchlist.add",
      { symbol: "BTCUSDT" },
      "Add BTCUSDT to Watchlist",
      "Thêm BTCUSDT vào Danh sách theo dõi",
      "将 BTCUSDT 添加到自选列表",
    ],
    [
      "chartMenu.watchlist.remove",
      { symbol: "BTCUSDT" },
      "Remove BTCUSDT from Watchlist",
      "Xóa BTCUSDT khỏi Danh sách theo dõi",
      "从自选列表移除 BTCUSDT",
    ],
    [
      "chartMenu.copyPrice",
      { price: "67,890.12" },
      "Copy Price 67,890.12",
      "Sao chép giá 67,890.12",
      "复制价格 67,890.12",
    ],
    [
      "chartMenu.sell",
      { symbol: "BTCUSDT", price: "67,890.12" },
      "Sell 1 BTCUSDT at 67,890.12",
      "Bán 1 BTCUSDT tại 67,890.12",
      "在 67,890.12 卖出 1 BTCUSDT",
    ],
    [
      "chartMenu.buy",
      { symbol: "BTCUSDT", price: "67,890.12" },
      "Buy 1 BTCUSDT above 67,890.12",
      "Mua 1 BTCUSDT trên 67,890.12",
      "在 67,890.12 上方买入 1 BTCUSDT",
    ],
    [
      "chartMenu.addOrder",
      { price: "67,890.12" },
      "Add Order at 67,890.12",
      "Thêm lệnh tại 67,890.12",
      "在 67,890.12 添加订单",
    ],
    [
      "chartMenu.horizontalLine",
      { price: "67,890.12" },
      "Draw Horizontal Line at 67,890.12",
      "Vẽ đường ngang tại 67,890.12",
      "在 67,890.12 绘制水平线",
    ],
    [
      "chartMenu.resetView",
      {},
      "Reset chart view",
      "Đặt lại chế độ xem biểu đồ",
      "重置图表视图",
    ],
    [
      "chartMenu.removeDrawings",
      {},
      "Remove drawings",
      "Xóa hình vẽ",
      "移除绘图",
    ],
    [
      "chartMenu.removeIndicators",
      {},
      "Remove indicators",
      "Xóa chỉ báo",
      "移除指标",
    ],
  ] as const;

  for (const [key, variables, english, vietnamese, chinese] of cases) {
    assert.ok(TRANSLATION_KEYS.includes(key as TranslationKey), `${key} is typed`);
    assert.equal(
      translate("en", key as TranslationKey, variables),
      english,
      `${key} en`,
    );
    assert.equal(
      translate("vi", key as TranslationKey, variables),
      vietnamese,
      `${key} vi`,
    );
    assert.equal(
      translate("zh", key as TranslationKey, variables),
      chinese,
      `${key} zh`,
    );
  }
});

test("legacy UI boundary translates exact copy and count patterns", () => {
  assert.equal(translateDocumentText("vi", "Indicators"), "Chỉ báo");
  assert.equal(
    translateDocumentText("vi", "  12 instruments  "),
    "  12 công cụ giao dịch  ",
  );
  assert.equal(
    translateDocumentText("en", "Hướng dẫn cài đặt"),
    "Setup guide",
  );
});

test("compatibility catalogs contain no empty or identity entries", () => {
  for (const [source, target] of [
    ...Object.entries(VI_UI_COPY),
    ...Object.entries(EN_UI_COPY),
  ]) {
    assert.ok(source.trim());
    assert.ok(target.trim(), source);
    assert.notEqual(source, target);
  }
});

test("Simplified Chinese has typed UI translations and preserves placeholders", () => {
  const language = "zh" as AppLanguage;
  assert.equal(translate(language, "drawing.tools"), "绘图工具");
  assert.equal(
    translate(language, "copier.oneShot.summary", {
      enabled: 2,
      eligible: 3,
    }),
    "已启用 2 个 · 3 个符合条件",
  );
  for (const key of TRANSLATION_KEYS) {
    const english = translate("en", key);
    const chinese = translate(language, key);
    assert.ok(chinese.trim(), key);
    const placeholders = (value: string) =>
      [...value.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(placeholders(chinese), placeholders(english), key);
  }
});

test("Simplified Chinese names every drawing tool and group", () => {
  const language = "zh" as AppLanguage;
  for (const entry of DRAWING_TOOL_MANIFEST) {
    assert.notEqual(
      drawingToolName(language, entry.id, entry.displayName),
      entry.displayName,
      entry.id,
    );
  }
  for (const group of DRAWING_TOOL_GROUPS) {
    assert.notEqual(
      drawingGroupName(language, group.id, group.label),
      group.label,
      group.id,
    );
  }
  assert.equal(drawingSectionName(language, "LINES"), "线");
  assert.deepEqual(
    drawingSyncModeText(language, "layout-symbol", {
      label: "Sync in layout",
      description: "Same symbol in this layout",
    }),
    { label: "在布局中同步", description: "在此布局的相同品种中同步" },
  );
});

test("Simplified Chinese translates legacy UI copy without changing unknown text", () => {
  const language = "zh" as AppLanguage;
  assert.equal(translateDocumentText(language, "Indicators"), "指标");
  assert.equal(translateDocumentText(language, "12 instruments"), "12 个交易品种");
  assert.equal(translateDocumentText(language, "Active (2)"), "进行中（2）");
  assert.equal(translateDocumentText(language, "Market data Connecting"), "市场数据连接中");
  assert.equal(translateDocumentText(language, "Close Drawing tools"), "关闭绘图工具");
  assert.equal(translateDocumentText(language, "custom user note"), "custom user note");
  for (const source of Object.keys(VI_UI_COPY)) {
    assert.ok(Object.prototype.hasOwnProperty.call(ZH_UI_COPY, source), source);
  }
  for (const [source, target] of Object.entries(ZH_UI_COPY)) {
    assert.ok(source.trim());
    assert.ok(target.trim(), source);
    assert.notEqual(source, target);
  }
  for (const source of Object.keys(EN_UI_COPY)) {
    assert.ok(Object.prototype.hasOwnProperty.call(ZH_LEGACY_VI_SOURCE_COPY, source), source);
  }
  for (const [source, target] of Object.entries(ZH_LEGACY_VI_SOURCE_COPY)) {
    assert.ok(source.trim());
    assert.ok(target.trim(), source);
  }
  assert.equal(translateDocumentText(language, "Quản lý account"), "管理账户");
});
