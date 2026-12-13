import type {
  DrawingTool,
  DrawingToolGroupId,
} from "@/types/drawingToolManifest";
import type { ExecutionAccountStatus } from "@/types/execution";
import {
  JA_DRAWING_GROUP_NAMES,
  JA_DRAWING_TOOL_NAMES,
  ZH_TW_DRAWING_GROUP_NAMES,
  ZH_TW_DRAWING_TOOL_NAMES,
} from "./additionalLocales";
import { KO_DRAWING_GROUP_NAMES, KO_DRAWING_TOOL_NAMES } from "./locales/ko/drawingNames";
import {
  LOCALE_DEFINITIONS,
  LOCALE_LABELS,
  LOCALE_MESSAGES,
  LOCALE_TAGS,
  type LocaleCode,
  type Messages,
} from "./locales";

/**
 * Every language currently shipped by the terminal. The union is derived from
 * the locale registry (`./locales/index.ts`), so adding a language pack
 * automatically extends this type.
 */
export type AppLanguage = LocaleCode;

/** Pick the best supported language for a browser locale. */
export function detectBrowserLanguage(language: string | undefined): AppLanguage {
  return matchBrowserLanguage(language) ?? "en";
}

export function matchBrowserLanguage(language: string | undefined): AppLanguage | null {
  const normalized = language?.trim().toLowerCase().replaceAll("_", "-") ?? "";
  let bestCode: AppLanguage | null = null;
  let bestPrefixLength = 0;
  for (const [code, meta] of Object.entries(LOCALE_DEFINITIONS)) {
    for (const prefix of meta.browserPrefixes) {
      if (prefix.length > bestPrefixLength && (normalized === prefix || normalized.startsWith(prefix + "-"))) {
        bestCode = code as AppLanguage;
        bestPrefixLength = prefix.length;
      }
    }
  }
  return bestCode;
}

/** Native-language labels supplied by each locale pack. */
export const APP_LANGUAGE_LABELS = LOCALE_LABELS;

/** BCP 47 tags used for `<html lang>` and `Intl` formatting. */
export const APP_LOCALES = LOCALE_TAGS;

/** Every key in the message catalogue. Derived from the `zh.ts` baseline. */
export type TranslationKey = keyof Messages;
export const TRANSLATION_KEYS = Object.keys(LOCALE_MESSAGES.en) as TranslationKey[];

const ENGLISH_COPY_KEYS = new Map<string, TranslationKey>();
for (const key of TRANSLATION_KEYS) {
  const english = LOCALE_MESSAGES.en[key];
  if (english !== undefined && !ENGLISH_COPY_KEYS.has(english)) {
    ENGLISH_COPY_KEYS.set(english, key);
  }
}

/**
 * Resolve a message for a language. A locale may explicitly declare a key as
 * `undefined` when no translation is needed; `zh`/`en` fall back to English,
 * and the key itself is the final defensive fallback.
 */
function messageFor(language: AppLanguage, key: TranslationKey): string {
  const localized = LOCALE_MESSAGES[language][key];
  if (localized !== undefined) return localized;
  return LOCALE_MESSAGES.en[key] ?? key;
}

export function translate(
  language: AppLanguage,
  key: TranslationKey,
  variables?: Record<string, string | number>,
): string {
  let value: string = messageFor(language, key);
  if (!variables) return value;
  for (const [name, replacement] of Object.entries(variables)) {
    value = value.replaceAll(`{${name}}`, String(replacement));
  }
  return value;
}

/** Translate static legacy DOM copy when it exactly matches an English UI label. */
export function translateEnglishCopy(
  language: AppLanguage,
  source: string,
): string | null {
  if (language === "en") return source;
  const key = ENGLISH_COPY_KEYS.get(source);
  return key ? translate(language, key) : null;
}

export type Translate = (
  key: TranslationKey,
  variables?: Record<string, string | number>,
) => string;

export const EXECUTION_STATUS_TRANSLATION_KEYS = {
  disabled: "execution.status.disabled",
  offline: "execution.status.offline",
  connecting: "execution.status.connecting",
  queued: "execution.status.queued",
  provisioning: "execution.status.provisioning",
  synchronizing: "execution.status.synchronizing",
  ready: "execution.status.ready",
  degraded: "execution.status.degraded",
  reconnecting: "execution.status.reconnecting",
  credentials_required: "execution.status.credentials_required",
  unsupported: "execution.status.unsupported",
  blocked: "execution.status.blocked",
  disconnected: "execution.status.disconnected",
} as const satisfies Record<ExecutionAccountStatus, TranslationKey>;

export const VI_DRAWING_TOOL_NAMES: Record<DrawingTool, string> = {
  cursor: "Mũi tên",
  crosshair: "Chữ thập",
  dotCursor: "Dấu chấm",
  demonstrationCursor: "Trình diễn",
  magicCursor: "Ma thuật",
  eraser: "Tẩy",
  measure: "Đo lường",
  zoomIn: "Phóng to",
  trendline: "Đường xu hướng",
  ray: "Tia",
  extendedLine: "Đường kéo dài",
  trendAngle: "Góc xu hướng",
  horizontal: "Đường ngang",
  horizRay: "Tia ngang",
  vertical: "Đường thẳng đứng",
  crossLine: "Đường chữ thập",
  infoLine: "Đường thông tin",
  channel: "Kênh song song",
  rectangle: "Hình chữ nhật",
  rotatedRect: "Hình chữ nhật xoay",
  circle: "Hình tròn",
  ellipse: "Hình elip",
  triangle: "Hình tam giác",
  polyline: "Đa tuyến",
  curve: "Đường cong",
  doubleCurve: "Đường cong kép",
  arc: "Hình cung",
  path: "Đường đi",
  fib: "Fibonacci (cũ)",
  fibRetracement: "Fibonacci thoái lui",
  fibExtension: "Fibonacci mở rộng theo xu hướng",
  text: "Văn bản",
  emoji: "Biểu tượng cảm xúc",
  long: "Vị thế mua",
  short: "Vị thế bán",
  brush: "Cọ",
  highlighter: "Bút đánh dấu",
  arrowMarker: "Mũi tên đánh dấu",
  arrow: "Mũi tên",
  arrowMarkUp: "Dấu mũi tên lên",
  arrowMarkDown: "Dấu mũi tên xuống",
  arrowMarkLeft: "Dấu mũi tên trái",
  arrowMarkRight: "Dấu mũi tên phải",
  priceRange: "Phạm vi Giá",
  dateRange: "Phạm vi Ngày",
  datePriceRange: "Phạm vi Ngày và Giá",
  flatTopBottom: "Đỉnh/Đáy Phẳng",
  disjointChannel: "Kênh Đứt gãy",
  note: "Ghi chú",
  anchoredNote: "Ghi chú neo",
  priceNote: "Ghi chú giá",
  pin: "Ghim",
  callout: "Chú thích",
  comment: "Bình luận",
  priceLabel: "Nhãn giá",
  signpost: "Biển báo",
  flag: "Cờ đánh dấu",
  cyclicLines: "Đường chu kỳ",
  fibTimeZone: "Múi giờ Fib",
  fibChannel: "Kênh Fib",
  fibSpeedFan: "Quạt Kháng cự Tốc độ Fib",
  fibSpeedArcs: "Vòng cung Kháng cự Tốc độ Fib",
  fibCircles: "Vòng Fib",
  fibSpiral: "Xoắn ốc Fib",
  fibWedge: "Cái nêm Fib",
  trendFibTime: "Fib Vùng Thời Gian Dựa Trên Xu Hướng",
  pitchfan: "Pitchfan",
  gannFan: "Quạt Gann",
  gannSquare: "Hình vuông Gann",
  gannSquareFixed: "Hình vuông Gann cố định",
  gannBox: "Hộp Gann",
  pitchfork: "Chĩa ba cổ điển",
  insidePitchfork: "Chĩa ba bên trong",
  schiffPitchfork: "Chĩa ba Schiff",
  modifiedSchiffPitchfork: "Chĩa ba Schiff đã sửa",
  abcdPattern: "Mô hình ABCD",
  xabcdPattern: "Mô hình XABCD",
  cypherPattern: "Mô hình Cypher",
  trianglePattern: "Mô hình Tam giác",
  threeDrivesPattern: "Mô hình Ba động lực",
  headShouldersPattern: "Mô hình Vai Đầu Vai",
  elliottImpulse: "Sóng đẩy Elliott",
  elliottTriangle: "Sóng tam giác Elliott",
  elliottTripleCombo: "Sóng kết hợp ba Elliott",
  elliottCorrection: "Sóng điều chỉnh Elliott",
  elliottDoubleCombo: "Sóng kết hợp kép Elliott",
  timeCycles: "Chu kỳ thời gian",
  sineLine: "Đường hình sin",
  anchoredVWAP: "VWAP neo",
  fixedVolumeProfile: "Hồ sơ Khối lượng Phạm vi Cố định",
  anchoredVolumeProfile: "Hồ sơ Khối lượng Phạm vi neo",
  regressionTrend: "Xu hướng hồi quy",
  barsPattern: "Mẫu hình Thanh",
  ghostFeed: "Nguồn cấp Ma",
  forecast: "Dự báo",
  sector: "Hình quạt",
  table: "Bảng",
  image: "Hình ảnh",
  socialEmbed: "Bài đăng X / ý tưởng",
};

const VI_DRAWING_GROUP_NAMES: Record<DrawingToolGroupId, string> = {
  cursor: "Con trỏ",
  lines: "Công cụ đường xu hướng",
  shapes: "Hình dạng hình học",
  fibonacci: "Công cụ Fibonacci và Gann",
  patterns: "Mô hình",
  measurements: "Công cụ dự báo và đo lường",
  positions: "Vị thế mua/bán",
  annotations: "Công cụ chú thích",
  icons: "Biểu tượng",
};

const ZH_CN_DRAWING_TOOL_NAMES: Record<DrawingTool, string> = {
  cursor: "箭头", crosshair: "十字光标", dotCursor: "点光标", demonstrationCursor: "演示光标", magicCursor: "魔法光标", eraser: "橡皮擦", measure: "测量", zoomIn: "放大", trendline: "趋势线", ray: "射线", extendedLine: "延长线", trendAngle: "趋势角度", horizontal: "水平线", horizRay: "水平射线", vertical: "垂直线", crossLine: "横线", infoLine: "信息线", channel: "平行通道", rectangle: "矩形", rotatedRect: "旋转矩形", circle: "圆", ellipse: "椭圆", triangle: "三角形", polyline: "折线", curve: "曲线", doubleCurve: "双曲线", arc: "弧形", path: "路径", fib: "斐波那契（旧版）", fibRetracement: "斐波那契回撤", fibExtension: "斐波那契趋势扩展", text: "文字", emoji: "表情符号", long: "多头仓位", short: "空头仓位", brush: "笔刷", highlighter: "荧光笔", arrowMarker: "箭头标记", arrow: "箭头", arrowMarkUp: "向上箭头", arrowMarkDown: "向下箭头", arrowMarkLeft: "向左箭头", arrowMarkRight: "向右箭头", priceRange: "价格范围", dateRange: "日期范围", datePriceRange: "日期和价格范围", flatTopBottom: "平顶/平底", disjointChannel: "不相交通道", note: "笔记", anchoredNote: "锚定笔记", priceNote: "价格笔记", pin: "置顶", callout: "标注", comment: "评论", priceLabel: "价格标签", signpost: "指示牌", flag: "旗标", cyclicLines: "循环线", fibTimeZone: "斐波那契时区", fibChannel: "斐波那契通道", fibSpeedFan: "斐波那契速度阻力扇", fibSpeedArcs: "斐波那契速度阻力弧", fibCircles: "斐波那契圈", fibSpiral: "斐波那契螺旋", fibWedge: "斐波那契楔形", trendFibTime: "斐波那契趋势时间", pitchfan: "倾斜扇形", gannFan: "江恩扇", gannSquare: "江恩正方", gannSquareFixed: "固定江恩正方", gannBox: "江恩箱", pitchfork: "分叉线", insidePitchfork: "内部分叉线", schiffPitchfork: "希夫干草叉", modifiedSchiffPitchfork: "改良希夫干草叉", abcdPattern: "ABCD形态", xabcdPattern: "XABCD形态", cypherPattern: "赛福形态", trianglePattern: "三角形态", threeDrivesPattern: "三驱形态", headShouldersPattern: "头肩形态", elliottImpulse: "艾略特脉冲波（1·2·3·4·5）", elliottTriangle: "艾略特三角波（A·B·C·D·E）", elliottTripleCombo: "艾略特三重组合浪（W·X·Y·X·Z）", elliottCorrection: "艾略特修正浪（A·B·C）", elliottDoubleCombo: "艾略特双重组合浪（W·X·Y）", timeCycles: "时间循环", sineLine: "正弦线", anchoredVWAP: "锚定VWAP", fixedVolumeProfile: "固定范围成交量分布图", anchoredVolumeProfile: "锚定成交量分布图", regressionTrend: "回归趋势", barsPattern: "K线形态", ghostFeed: "模拟K线", forecast: "仓位预测", sector: "扇形", table: "表格", image: "图片", socialEmbed: "帖子/观点",
};

const ZH_CN_DRAWING_GROUP_NAMES: Record<DrawingToolGroupId, string> = {
  cursor: "光标",
  lines: "趋势工具",
  shapes: "几何形状",
  fibonacci: "江恩和斐波那契工具",
  patterns: "形态",
  measurements: "预测和测量工具",
  positions: "多头/空头仓位",
  annotations: "注释工具",
  icons: "图标",
};

export function drawingToolName(
  language: AppLanguage,
  tool: DrawingTool,
  englishName: string,
): string {
  if (language === "zh-TW") return ZH_TW_DRAWING_TOOL_NAMES[tool] ?? englishName;
  if (language === "ja") return JA_DRAWING_TOOL_NAMES[tool] ?? englishName;
  if (language === "vi") return VI_DRAWING_TOOL_NAMES[tool];
  if (language === "ko") return KO_DRAWING_TOOL_NAMES[tool];
  if (language === "zh") return ZH_CN_DRAWING_TOOL_NAMES[tool];
  return englishName;
}

export function drawingGroupName(
  language: AppLanguage,
  group: DrawingToolGroupId,
  englishName: string,
): string {
  if (language === "zh-TW") return ZH_TW_DRAWING_GROUP_NAMES[group] ?? englishName;
  if (language === "ja") return JA_DRAWING_GROUP_NAMES[group] ?? englishName;
  if (language === "vi") return VI_DRAWING_GROUP_NAMES[group];
  if (language === "ko") return KO_DRAWING_GROUP_NAMES[group];
  if (language === "zh") return ZH_CN_DRAWING_GROUP_NAMES[group];
  return englishName;
}

export function drawingSectionName(
  language: AppLanguage,
  section: string | undefined,
): string | undefined {
  if (!section || language === "en") return section;
  const names = language === "vi"
    ? { LINES: "ĐƯỜNG", CHANNELS: "KÊNH", PITCHFORKS: "GANN VÀ PITCHFORK", BRUSHES: "CỌ", ARROWS: "MŨI TÊN", SHAPES: "HÌNH DẠNG" }
    : language === "ko"
      ? { LINES: "선", CHANNELS: "채널", PITCHFORKS: "피치포크", FIBONACCI: "피보나치", GANN: "갠", BRUSHES: "브러시", ARROWS: "화살표", SHAPES: "도형" }
      : language === "zh"
      ? { LINES: "线", CHANNELS: "通道", PITCHFORKS: "分叉线", FIBONACCI: "斐波那契", GANN: "江恩", BRUSHES: "画笔", ARROWS: "箭头", SHAPES: "形状" }
      : language === "zh-TW"
        ? { LINES: "線條", CHANNELS: "通道", PITCHFORKS: "分叉線", BRUSHES: "畫筆", ARROWS: "箭頭", SHAPES: "形狀" }
        : language === "ja"
          ? { LINES: "ライン", CHANNELS: "チャネル", PITCHFORKS: "ピッチフォーク", BRUSHES: "ブラシ", ARROWS: "矢印", SHAPES: "図形" }
          : undefined;
  return names?.[section as keyof typeof names] ?? section;
}

export function drawingSyncModeText(
  language: AppLanguage,
  id: "chart-only" | "layout-symbol" | "global",
  english: { label: string; description: string },
): { label: string; description: string } {
  if (language === "en") return english;
  if (language === "zh") {
    return {
      "chart-only": { label: "不同步", description: "仅限此图表" },
      "layout-symbol": { label: "在布局中同步", description: "在此布局的相同品种中同步" },
      global: { label: "全局同步", description: "在所有布局的相同品种中同步" },
    }[id];
  }
  if (language === "zh-TW") {
    return {
      "chart-only": { label: "不同步", description: "僅限此圖表" },
      "layout-symbol": { label: "在版面中同步", description: "同步此版面中的相同商品" },
      global: { label: "全域同步", description: "同步所有版面中的相同商品" },
    }[id];
  }
  if (language === "ja") {
    return {
      "chart-only": { label: "同期しない", description: "このチャートのみ" },
      "layout-symbol": { label: "レイアウト内で同期", description: "このレイアウトの同じ銘柄で同期" },
      global: { label: "全体で同期", description: "すべてのレイアウトの同じ銘柄で同期" },
    }[id];
  }
  if (language === "ko") {
    return {
      "chart-only": { label: "동기화 안 함", description: "이 차트에만 적용" },
      "layout-symbol": { label: "레이아웃 내 동기화", description: "이 레이아웃의 같은 종목에서 동기화" },
      global: { label: "전체 동기화", description: "모든 레이아웃의 같은 종목에서 동기화" },
    }[id];
  }
  return {
    "chart-only": {
      label: "Không đồng bộ",
      description: "Chỉ biểu đồ này",
    },
    "layout-symbol": {
      label: "Đồng bộ trong bố cục",
      description: "Cùng mã trong bố cục này",
    },
    global: {
      label: "Đồng bộ toàn cục",
      description: "Cùng mã trong mọi bố cục",
    },
  }[id];
}

export interface IndicatorLocalization {
  name: string;
  description: string;
}

export const BUILTIN_INDICATOR_LOCALIZATIONS: Partial<
  Record<AppLanguage, Record<string, IndicatorLocalization>>
> = {
  en: {
    SMA: { name: "Simple Moving Average (SMA)", description: "Simple moving average with source, offset, and optional smoothing MA" },
    EMA: { name: "Exponential Moving Average (EMA)", description: "Exponential moving average with SMA-seeded warmup and smoothing" },
    WMA: { name: "Weighted Moving Average (WMA)", description: "Weighted moving average that emphasizes the most recent prices" },
    VWAP: { name: "Volume Weighted Average Price (VWAP)", description: "Anchor-period VWAP with standard deviation and percentage bands" },
    VSA: { name: "Volume Spread Analysis (VSA)", description: "Wyckoff volume classification with per-bar volume palette" },
    RSI: { name: "Relative Strength Index (RSI)", description: "Wilder RSI oscillator with smoothing MA and 70/50/30 bands" },
    MACD: { name: "Moving Average Convergence Divergence (MACD)", description: "Trend and momentum oscillator with 4-color histogram" },
    BOLL: { name: "Bollinger Bands (BOLL)", description: "Bollinger Bands with configurable basis MA, StdDev, and shaded channel" },
    KDJ: { name: "KDJ Indicator (KDJ)", description: "Classic KDJ stochastic oscillator with RMA/SMA smoothing and J line" },
    ATR: { name: "Average True Range (ATR)", description: "Wilder average true range volatility with selectable smoothing" },
    STOCH: { name: "Stochastic Oscillator", description: "Stochastic %K and %D oscillator with 80/20 reference bands" },
    CCI: { name: "Commodity Channel Index (CCI)", description: "Commodity channel index with overbought and oversold bands" },
    WILLIAMSR: { name: "Williams Percent Range (%R)", description: "Williams %R momentum oscillator with overbought and oversold bands" },
    OBV: { name: "On Balance Volume (OBV)", description: "Cumulative volume flow that follows the closing direction" },
    MFI: { name: "Money Flow Index (MFI)", description: "Volume-weighted momentum oscillator with 80/20 bands" },
    ROC: { name: "Rate of Change (ROC)", description: "Percent price change over a lookback period" },
    MOMENTUM: { name: "Momentum", description: "Price difference over a lookback period" },
    DONCHIAN: { name: "Donchian Channels", description: "Highest high and lowest low channel with a midline" },
    KELTNER: { name: "Keltner Channels", description: "Moving average channel offset by an ATR multiple" },
    SUPERTREND: { name: "SuperTrend", description: "ATR-based trend-following overlay with directional color" },
    PSAR: { name: "Parabolic SAR", description: "Parabolic stop-and-reverse trend overlay" },
    ICHIMOKU: { name: "Ichimoku Cloud", description: "Conversion, base, and leading span lines with cloud fill" },
    DMI: { name: "Directional Movement Index (DMI)", description: "Plus and minus directional indicators with the ADX trend filter" },
    ADR: { name: "Average Daily Range (ADR)", description: "ADR 50 support/resistance levels, zones, labels, distances, and dashboard" },
    FVG: { name: "Fair Value Gap (FVG)", description: "Threshold, mitigation, dynamic fair-value-gap zones, and dashboard" },
  },
  zh: {
    SMA: { name: "简单移动平均线 (SMA)", description: "简单移动平均线（支持来源、偏移与平滑均线）" },
    EMA: { name: "指数移动平均线 (EMA)", description: "指数移动平均线（按 TV 初始 SMA 种子递推）" },
    WMA: { name: "加权移动平均线 (WMA)", description: "加权移动平均线（近期价格权重更高）" },
    VWAP: { name: "成交量加权平均价 (VWAP)", description: "支持锚定周期与标准差/百分比通道带的 VWAP" },
    VSA: { name: "量价分析 (VSA)", description: "基于威科夫理论的量价形态分类与柱线调色板" },
    RSI: { name: "相对强弱指标 (RSI)", description: "标准 Wilder RSI 振荡器（含平滑均线与 70/50/30 参考带）" },
    MACD: { name: "平滑异同移动平均线 (MACD)", description: "趋势与动量振荡器（含四色直方图与零轴）" },
    BOLL: { name: "布林带 (BOLL)", description: "布林带（可配中轨均线类型、标准差倍数与通道填充）" },
    KDJ: { name: "随机指标 KDJ", description: "经典 KDJ 振荡器（支持 RMA/SMA 平滑与 J 线）" },
    ATR: { name: "平均真实波幅 (ATR)", description: "Wilder 平均真实波幅（可选平滑方式）" },
    STOCH: { name: "随机振荡指标 (Stochastic)", description: "随机指标 %K 与 %D 振荡器（含 80/20 参考带）" },
    CCI: { name: "顺势指标 (CCI)", description: "顺势指标（含超买超卖参考带）" },
    WILLIAMSR: { name: "威廉指标 (%R)", description: "威廉 %R 动量振荡器（含超买超卖参考带）" },
    OBV: { name: "能量潮 (OBV)", description: "按收盘涨跌方向累计的成交量指标" },
    MFI: { name: "资金流量指标 (MFI)", description: "结合价格与成交量的动量振荡器（含 80/20 参考带）" },
    ROC: { name: "变动率 (ROC)", description: "指定周期内的价格百分比变化" },
    MOMENTUM: { name: "动量指标 (Momentum)", description: "指定周期内的价格差值" },
    DONCHIAN: { name: "唐奇安通道 (Donchian)", description: "最高价与最低价构成的通道及中轨" },
    KELTNER: { name: "肯特纳通道 (Keltner)", description: "以均线为中轨、按 ATR 倍数偏移的通道" },
    SUPERTREND: { name: "超级趋势 (SuperTrend)", description: "基于 ATR 的趋势跟随指标（按方向着色）" },
    PSAR: { name: "抛物线转向 (Parabolic SAR)", description: "抛物线止损转向趋势指标" },
    ICHIMOKU: { name: "一目均衡表 (Ichimoku)", description: "转换线、基准线与先行带及云层填充" },
    DMI: { name: "趋向指标 (DMI)", description: "正负趋向指标与 ADX 趋势强度过滤" },
    ADR: { name: "平均日波动范围 (ADR)", description: "ADR 50 支撑/阻力水平、区域、标签、距离及信息面板" },
    FVG: { name: "合理价值缺口 (FVG)", description: "阈值、回补缓解、动态合理价值缺口区域及信息面板" },
  },
  "zh-TW": {
    SMA: { name: "簡單移動平均線 (SMA)", description: "簡單移動平均線（支援來源、偏移與平滑均線）" },
    EMA: { name: "指數移動平均線 (EMA)", description: "指數移動平均線（依 TV 初始 SMA 種子遞推）" },
    WMA: { name: "加權移動平均線 (WMA)", description: "加權移動平均線（近期價格權重更高）" },
    VWAP: { name: "成交量加權平均價 (VWAP)", description: "支援錨定週期與標準差/百分比通道帶的 VWAP" },
    VSA: { name: "量價分析 (VSA)", description: "基於威科夫理論的量價形態分類與K線調色板" },
    RSI: { name: "相對強弱指標 (RSI)", description: "標準 Wilder RSI 震盪指標（含平滑均線與 70/50/30 參考帶）" },
    MACD: { name: "平滑異同移動平均線 (MACD)", description: "趨勢與動量震盪指標（含四色直方圖與零軸）" },
    BOLL: { name: "布林通道 (BOLL)", description: "布林通道（可配中軌均線類型、標準差倍數與通道填充）" },
    KDJ: { name: "隨機指標 KDJ", description: "經典 KDJ 震盪指標（支援 RMA/SMA 平滑與 J 線）" },
    ATR: { name: "平均真實波幅 (ATR)", description: "Wilder 平均真實波幅（可選平滑方式）" },
    STOCH: { name: "隨機振盪指標 (Stochastic)", description: "隨機指標 %K 與 %D 震盪器（含 80/20 參考帶）" },
    CCI: { name: "順勢指標 (CCI)", description: "順勢指標（含超買超賣參考帶）" },
    WILLIAMSR: { name: "威廉指標 (%R)", description: "威廉 %R 動量震盪器（含超買超賣參考帶）" },
    OBV: { name: "能量潮 (OBV)", description: "依收盤漲跌方向累計的成交量指標" },
    MFI: { name: "資金流量指標 (MFI)", description: "結合價格與成交量的動量震盪器（含 80/20 參考帶）" },
    ROC: { name: "變動率 (ROC)", description: "指定週期內的價格百分比變化" },
    MOMENTUM: { name: "動量指標 (Momentum)", description: "指定週期內的價格差值" },
    DONCHIAN: { name: "唐奇安通道 (Donchian)", description: "最高價與最低價構成的通道及中軌" },
    KELTNER: { name: "肯特納通道 (Keltner)", description: "以均線為中軌、按 ATR 倍數偏移的通道" },
    SUPERTREND: { name: "超級趨勢 (SuperTrend)", description: "基於 ATR 的趨勢跟隨指標（依方向著色）" },
    PSAR: { name: "拋物線轉向 (Parabolic SAR)", description: "拋物線止損轉向趨勢指標" },
    ICHIMOKU: { name: "一目均衡表 (Ichimoku)", description: "轉換線、基準線與先行帶及雲層填充" },
    DMI: { name: "趨向指標 (DMI)", description: "正負趨向指標與 ADX 趨勢強度過濾" },
    ADR: { name: "平均日波動範圍 (ADR)", description: "ADR 50 支撐/阻力水平、區域、標籤、距離及資訊面板" },
    FVG: { name: "合理價值缺口 (FVG)", description: "閾值、回補緩解、動態合理價值缺口區域及資訊面板" },
  },
  ja: {
    SMA: { name: "単純移動平均線 (SMA)", description: "ソース・オフセット・平滑MA対応の単純移動平均線" },
    EMA: { name: "指数平滑移動平均線 (EMA)", description: "SMA初期シード方式の指数平滑移動平均線" },
    WMA: { name: "加重移動平均線 (WMA)", description: "直近の価格を重視する加重移動平均線" },
    VWAP: { name: "出来高加重平均価格 (VWAP)", description: "アンカー期間と標準偏差/％バンド対応 VWAP" },
    VSA: { name: "ボリューム・スプレッド・アナリシス (VSA)", description: "ワイコフ理論に基づく出来高分類とバーカラー" },
    RSI: { name: "相対力指数 (RSI)", description: "平滑MAおよび70/50/30基準バンド付き標準 RSI" },
    MACD: { name: "移動平均収束拡散法 (MACD)", description: "4色ヒストグラムとゼロライン付きオシレーター" },
    BOLL: { name: "ボリンジャーバンド (BOLL)", description: "基準MA種別・標準偏差・バンド背景塗り対応" },
    KDJ: { name: "KDJ オシレーター (KDJ)", description: "RMA/SMA平滑とJラインを備えたKDJ" },
    ATR: { name: "アベレージ・トゥルー・レンジ (ATR)", description: "平滑化を選択できる Wilder の平均真の値幅" },
    STOCH: { name: "ストキャスティクス (Stochastic)", description: "%K と %D のオシレーター（80/20 基準バンド付き）" },
    CCI: { name: "商品チャネル指数 (CCI)", description: "買われ過ぎ・売られ過ぎバンド付きの CCI" },
    WILLIAMSR: { name: "ウィリアムズ %R", description: "買われ過ぎ・売られ過ぎバンド付きの %R オシレーター" },
    OBV: { name: "オン・バランス・ボリューム (OBV)", description: "終値の方向に沿って累積する出来高指標" },
    MFI: { name: "マネー・フロー・インデックス (MFI)", description: "価格と出来高を組み合わせたオシレーター（80/20 バンド）" },
    ROC: { name: "変化率 (ROC)", description: "指定期間の価格変化率（％）" },
    MOMENTUM: { name: "モメンタム", description: "指定期間の価格差" },
    DONCHIAN: { name: "ドンチャン・チャネル", description: "最高値と最安値によるチャネルと中心線" },
    KELTNER: { name: "ケルトナーチャネル", description: "移動平均を ATR 倍でオフセットしたチャネル" },
    SUPERTREND: { name: "スーパートレンド", description: "ATR ベースのトレンド追随指標（方向別カラー）" },
    PSAR: { name: "パラボリック SAR", description: "パラボリックのストップ・アンド・リバース指標" },
    ICHIMOKU: { name: "一目均衡表", description: "転換線・基準線・先行スパンと雲の塗り" },
    DMI: { name: "方向性指数 (DMI)", description: "+DI/-DI と ADX によるトレンド強度" },
    ADR: { name: "平均日足レンジ (ADR)", description: "ADR 50 サポート/レジスタンスライン、ゾーン、ラベル、距離、ダッシュボード" },
    FVG: { name: "フェア・バリュー・ギャップ (FVG)", description: "閾値、緩和、動的フェアバリューギャップゾーン、ダッシュボード" },
  },
  ko: {
    SMA: { name: "단순 이동평균(SMA)", description: "가격 출처와 오프셋을 설정하고 선택적으로 추가 이동평균으로 평활화하는 단순 이동평균" },
    EMA: { name: "지수 이동평균(EMA)", description: "초기 구간을 SMA로 계산해 시작값을 설정하고 평활화하는 지수 이동평균" },
    WMA: { name: "가중 이동평균(WMA)", description: "최근 가격에 더 높은 가중치를 주는 이동평균" },
    VWAP: { name: "거래량 가중 평균 가격(VWAP)", description: "기준 기간 VWAP와 표준편차 및 백분율 밴드" },
    VSA: { name: "거래량 스프레드 분석(VSA)", description: "와이코프 거래량 분류와 봉별 거래량 색상 팔레트" },
    RSI: { name: "상대강도지수(RSI)", description: "평활 이동평균과 70/50/30 기준 밴드를 제공하는 와일더 RSI 오실레이터" },
    MACD: { name: "이동평균 수렴·확산(MACD)", description: "4색 히스토그램을 표시하는 추세 및 모멘텀 오실레이터" },
    BOLL: { name: "볼린저 밴드(BOLL)", description: "기준 이동평균 종류, 표준편차 및 음영 채널을 설정할 수 있는 볼린저 밴드" },
    KDJ: { name: "KDJ 지표(KDJ)", description: "RMA/SMA 평활과 J선을 제공하는 기본 KDJ 스토캐스틱 오실레이터" },
    ATR: { name: "평균 실제 범위(ATR)", description: "평활 방식을 선택할 수 있는 와일더 평균 실제 범위 변동성 지표" },
    STOCH: { name: "스토캐스틱 오실레이터", description: "80/20 기준 밴드를 표시하는 %K 및 %D 오실레이터" },
    CCI: { name: "상품채널지수(CCI)", description: "과매수 및 과매도 밴드를 표시하는 상품채널지수" },
    WILLIAMSR: { name: "윌리엄스 %R", description: "과매수 및 과매도 밴드를 표시하는 모멘텀 오실레이터" },
    OBV: { name: "거래량 균형 지표(OBV)", description: "종가의 방향을 따라 누적되는 거래량 흐름" },
    MFI: { name: "자금 흐름 지수(MFI)", description: "80/20 밴드를 표시하는 거래량 가중 모멘텀 오실레이터" },
    ROC: { name: "변화율(ROC)", description: "조회 기간 동안의 가격 변동률" },
    MOMENTUM: { name: "모멘텀", description: "조회 기간 동안의 가격 차이" },
    DONCHIAN: { name: "돈치안 채널", description: "최고가와 최저가 및 중앙선을 표시하는 채널" },
    KELTNER: { name: "켈트너 채널", description: "이동평균을 ATR 배수만큼 이동해 표시하는 채널" },
    SUPERTREND: { name: "슈퍼트렌드", description: "방향에 따라 색상을 표시하는 ATR 기반 추세 추종 오버레이" },
    PSAR: { name: "파라볼릭 SAR", description: "파라볼릭 스톱 앤 리버스 추세 오버레이" },
    ICHIMOKU: { name: "일목균형표", description: "전환선, 기준선, 선행 스팬 및 구름 채우기" },
    DMI: { name: "방향성 운동 지수(DMI)", description: "ADX 추세 필터를 포함한 플러스 및 마이너스 방향성 지표" },
    ADR: { name: "평균 일중 범위(ADR)", description: "ADR 50 지지·저항 레벨, 구역, 레이블, 거리 및 대시보드" },
    FVG: { name: "공정 가치 갭(FVG)", description: "임계값, 완화 조건, 동적 공정 가치 갭 구역 및 대시보드" },
  },
  vi: {
    SMA: { name: "Đường trung bình động đơn giản (SMA)", description: "Đường trung bình động đơn giản hỗ trợ nguồn, dịch chuyển và làm mượt" },
    EMA: { name: "Đường trung bình động hàm mũ (EMA)", description: "EMA khởi tạo bằng SMA chuẩn TradingView" },
    WMA: { name: "Đường trung bình động có trọng số (WMA)", description: "Đường trung bình động có trọng số nhấn mạnh giá gần nhất" },
    VWAP: { name: "Giá bình quân theo khối lượng (VWAP)", description: "VWAP theo chu kỳ neo và dải độ lệch chuẩn/phần trăm" },
    VSA: { name: "Phân tích chênh lệch khối lượng (VSA)", description: "Phân loại khối lượng Wyckoff với bảng màu theo từng thanh" },
    RSI: { name: "Chỉ số sức mạnh tương đối (RSI)", description: "RSI chuẩn kèm đường làm mượt MA và vùng tham chiếu 70/50/30" },
    MACD: { name: "Phân kỳ hội tụ đường trung bình động (MACD)", description: "Chỉ báo động lượng kèm biểu đồ 4 màu và đường 0" },
    BOLL: { name: "Dải Bollinger (BOLL)", description: "Dải Bollinger tùy chỉnh loại MA cơ sở, độ lệch chuẩn và tô nền" },
    KDJ: { name: "Chỉ báo KDJ", description: "Bộ dao động KDJ cổ điển với làm mượt RMA/SMA và đường J" },
    ATR: { name: "Biên độ thực trung bình (ATR)", description: "Biên độ thực trung bình Wilder với tùy chọn làm mượt" },
    STOCH: { name: "Bộ dao động Stochastic", description: "Bộ dao động %K và %D kèm vùng tham chiếu 80/20" },
    CCI: { name: "Chỉ số kênh hàng hóa (CCI)", description: "Chỉ số kênh hàng hóa kèm vùng quá mua quá bán" },
    WILLIAMSR: { name: "Chỉ báo Williams %R", description: "Bộ dao động động lượng %R kèm vùng quá mua quá bán" },
    OBV: { name: "Khối lượng cân bằng (OBV)", description: "Khối lượng tích lũy theo hướng giá đóng cửa" },
    MFI: { name: "Chỉ số dòng tiền (MFI)", description: "Bộ dao động kết hợp giá và khối lượng với vùng 80/20" },
    ROC: { name: "Tỷ lệ thay đổi (ROC)", description: "Phần trăm thay đổi giá trong một chu kỳ" },
    MOMENTUM: { name: "Động lượng", description: "Chênh lệch giá trong một chu kỳ" },
    DONCHIAN: { name: "Kênh Donchian", description: "Kênh giá cao nhất và thấp nhất kèm đường trung tâm" },
    KELTNER: { name: "Kênh Keltner", description: "Kênh lấy đường trung bình động lệch theo bội số ATR" },
    SUPERTREND: { name: "SuperTrend", description: "Chỉ báo theo xu hướng dựa trên ATR với màu theo hướng" },
    PSAR: { name: "Parabolic SAR", description: "Chỉ báo dừng và đảo chiều dạng parabol" },
    ICHIMOKU: { name: "Mây Ichimoku", description: "Đường chuyển đổi, đường cơ sở, dải dẫn và tô mây" },
    DMI: { name: "Chỉ số chuyển động định hướng (DMI)", description: "Chỉ số +DI, -DI và bộ lọc xu hướng ADX" },
    ADR: { name: "Biên độ dao động trung bình hàng ngày (ADR)", description: "Các mức hỗ trợ/kháng cự ADR 50, vùng, nhãn, khoảng cách và bảng thông tin" },
    FVG: { name: "Khoảng trống giá trị hợp lý (FVG)", description: "Ngưỡng, giảm thiểu, vùng chênh lệch giá trị hợp lý động và bảng thông tin" },
  },
};

export function indicatorDisplayName(
  language: AppLanguage,
  type: string,
  englishName?: string,
): string {
  const upper = type.toUpperCase().trim();
  const entry = BUILTIN_INDICATOR_LOCALIZATIONS[language]?.[upper];
  if (entry) return entry.name;
  return englishName || type;
}

export function indicatorDisplayDescription(
  language: AppLanguage,
  type: string,
  englishDescription?: string,
): string {
  const upper = type.toUpperCase().trim();
  const entry = BUILTIN_INDICATOR_LOCALIZATIONS[language]?.[upper];
  if (entry) return entry.description;
  return englishDescription || "";
}

