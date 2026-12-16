import type { DrawingTool, DrawingToolGroupId } from "@/types/drawingToolManifest";
import {
  JA_DRAWING_GROUP_NAMES,
  JA_DRAWING_TOOL_NAMES,
  ZH_TW_DRAWING_GROUP_NAMES,
  ZH_TW_DRAWING_TOOL_NAMES,
} from "./additionalLocales";
import { KO_DRAWING_GROUP_NAMES, KO_DRAWING_TOOL_NAMES } from "./locales/ko/drawingNames";
import type { AppLanguage } from "./localization";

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
