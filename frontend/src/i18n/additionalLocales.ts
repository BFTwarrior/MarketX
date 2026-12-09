import type { DrawingTool, DrawingToolGroupId } from "@/types/drawingToolManifest";

/**
 * Backwards-compatible entry point for locale packs.
 *
 * Message packs now live in `./locales/*`; these aliases keep existing imports
 * working while new code should import from `@/i18n/locales` directly.
 */
export { default as ZH_TW_TRANSLATIONS } from "./locales/zh-TW";
export { default as JA_TRANSLATIONS } from "./locales/ja";

/** Traditional Chinese drawing-tool labels. */
export const ZH_TW_DRAWING_TOOL_NAMES: Record<DrawingTool, string> = {
  cursor: "箭頭", crosshair: "十字準線", dotCursor: "點游標", demonstrationCursor: "演示游標", magicCursor: "魔法游標", eraser: "橡皮擦", measure: "測量", zoomIn: "放大", trendline: "趨勢線", ray: "射線", extendedLine: "延長線", trendAngle: "趨勢角度", horizontal: "水平線", horizRay: "水平射線", vertical: "垂直線", crossLine: "十字線", infoLine: "資訊線", channel: "平行通道", rectangle: "矩形", rotatedRect: "旋轉矩形", circle: "圓形", ellipse: "橢圓", triangle: "三角形", polyline: "折線", curve: "曲線", doubleCurve: "雙曲線", arc: "弧形", path: "路徑", fib: "斐波那契（舊版）", fibRetracement: "斐波那契回撤", fibExtension: "斐波那契趨勢擴展", text: "文字", emoji: "表情符號", long: "多頭部位", short: "空頭部位", brush: "筆刷", highlighter: "螢光筆", arrowMarker: "箭頭標記", arrow: "箭頭", arrowMarkUp: "向上箭頭", arrowMarkDown: "向下箭頭", arrowMarkLeft: "向左箭頭", arrowMarkRight: "向右箭頭", priceRange: "價格範圍", dateRange: "日期範圍", datePriceRange: "日期與價格範圍", flatTopBottom: "平頂/平底", disjointChannel: "不相交通道", note: "筆記", anchoredNote: "定錨筆記", priceNote: "價格筆記", pin: "圖釘", callout: "標註", comment: "評論", priceLabel: "價格標籤", signpost: "指示牌", flag: "旗標", cyclicLines: "循環線", fibTimeZone: "斐波那契時區", fibChannel: "斐波那契通道", fibSpeedFan: "斐波那契速度阻力扇", fibSpeedArcs: "斐波那契速度阻力弧", fibCircles: "斐波那契圓", fibSpiral: "斐波那契螺旋", fibWedge: "斐波那契楔形", trendFibTime: "斐波那契趨勢時間", pitchfan: "傾斜扇形", gannFan: "江恩扇", gannSquare: "江恩正方形", gannSquareFixed: "固定江恩正方形", gannBox: "江恩箱", pitchfork: "分叉線", insidePitchfork: "內部分叉線", schiffPitchfork: "席夫分叉線", modifiedSchiffPitchfork: "改良席夫分叉線", abcdPattern: "ABCD形態", xabcdPattern: "XABCD形態", cypherPattern: "賽佛形態", trianglePattern: "三角形形態", threeDrivesPattern: "三驅動形態", headShouldersPattern: "頭肩形態", elliottImpulse: "艾略特推動浪（1·2·3·4·5）", elliottTriangle: "艾略特三角浪（A·B·C·D·E）", elliottTripleCombo: "艾略特三重組合浪（W·X·Y·X·Z）", elliottCorrection: "艾略特修正浪（A·B·C）", elliottDoubleCombo: "艾略特雙重組合浪（W·X·Y）", timeCycles: "時間週期", sineLine: "正弦線", anchoredVWAP: "定錨 VWAP", fixedVolumeProfile: "固定範圍成交量分佈圖", anchoredVolumeProfile: "定錨成交量分佈圖", regressionTrend: "回歸趨勢", barsPattern: "K線形態", ghostFeed: "模擬K線", forecast: "預測", sector: "扇形", table: "表格", image: "圖片", socialEmbed: "貼文/觀點",
};

export const ZH_TW_DRAWING_GROUP_NAMES: Record<DrawingToolGroupId, string> = {
  cursor: "游標", lines: "趨勢工具", shapes: "幾何圖形", fibonacci: "江恩與斐波那契工具", patterns: "形態", measurements: "預測與測量工具", positions: "多頭/空頭部位", annotations: "註解工具", icons: "圖示",
};

export const JA_DRAWING_TOOL_NAMES: Record<DrawingTool, string> = {
  cursor: "矢印", crosshair: "十字カーソル", dotCursor: "ドットカーソル", demonstrationCursor: "デモカーソル", magicCursor: "マジックカーソル", eraser: "消しゴム", measure: "ものさし", zoomIn: "ズームイン", trendline: "トレンドライン", ray: "レイ（半直線）", extendedLine: "延長線", trendAngle: "トレンド角度", horizontal: "水平線", horizRay: "水平レイ", vertical: "垂直線", crossLine: "クロスライン", infoLine: "情報ライン", channel: "平行チャネル", rectangle: "長方形", rotatedRect: "回転長方形", circle: "円", ellipse: "楕円", triangle: "三角形", polyline: "折れ線", curve: "曲線", doubleCurve: "二重曲線", arc: "円弧", path: "パス", fib: "フィボナッチ（旧版）", fibRetracement: "フィボナッチ・リトレースメント", fibExtension: "フィボナッチ・エクステンション", text: "テキスト", emoji: "絵文字", long: "ロングポジション", short: "ショートポジション", brush: "ブラシ", highlighter: "蛍光ペン", arrowMarker: "矢印マーカー", arrow: "矢印", arrowMarkUp: "上向き矢印", arrowMarkDown: "下向き矢印", arrowMarkLeft: "左向き矢印", arrowMarkRight: "右向き矢印", priceRange: "価格範囲", dateRange: "日付範囲", datePriceRange: "日付と価格範囲", flatTopBottom: "フラットトップ/ボトム", disjointChannel: "不連続チャネル", note: "ノート", anchoredNote: "固定ノート", priceNote: "価格ノート", pin: "ピン", callout: "吹き出し", comment: "コメント", priceLabel: "価格ラベル", signpost: "道標", flag: "フラッグ", cyclicLines: "サイクルライン", fibTimeZone: "フィボナッチ・タイムゾーン", fibChannel: "フィボナッチ・チャネル", fibSpeedFan: "フィボナッチ・スピードレジスタンス・ファン", fibSpeedArcs: "フィボナッチ・スピードレジスタンス・アーク", fibCircles: "フィボナッチ・サークル", fibSpiral: "フィボナッチ・スパイラル", fibWedge: "フィボナッチ・ウェッジ", trendFibTime: "トレンドベースのフィボナッチ・タイム", pitchfan: "ピッチファン", gannFan: "ギャン・ファン", gannSquare: "ギャン・スクエア", gannSquareFixed: "ギャン・スクエア（固定）", gannBox: "ギャン・ボックス", pitchfork: "ピッチフォーク", insidePitchfork: "インサイド・ピッチフォーク", schiffPitchfork: "シフ・ピッチフォーク", modifiedSchiffPitchfork: "変形シフ・ピッチフォーク", abcdPattern: "ABCDパターン", xabcdPattern: "XABCDパターン", cypherPattern: "サイファー・パターン", trianglePattern: "トライアングル・パターン", threeDrivesPattern: "スリードライブ・パターン", headShouldersPattern: "ヘッドアンドショルダー", elliottImpulse: "エリオット推進波 (1-2-3-4-5)", elliottTriangle: "エリオット・トライアングル波 (A-B-C-D-E)", elliottTripleCombo: "エリオット複合3波 (W-X-Y-X-Z)", elliottCorrection: "エリオット修正波 (A-B-C)", elliottDoubleCombo: "エリオット複合2波 (W-X-Y)", timeCycles: "タイムサイクル", sineLine: "サインライン", anchoredVWAP: "アンカーVWAP", fixedVolumeProfile: "固定期間出来高プロファイル", anchoredVolumeProfile: "アンカー出来高プロファイル", regressionTrend: "回帰トレンド", barsPattern: "バーパターン", ghostFeed: "ゴーストフィード", forecast: "予測", sector: "セクター", table: "テーブル", image: "画像", socialEmbed: "投稿 / アイデア",
};

export const JA_DRAWING_GROUP_NAMES: Record<DrawingToolGroupId, string> = {
  cursor: "カーソル", lines: "トレンドライン", shapes: "幾何学図形", fibonacci: "フィボナッチ＆ギャン", patterns: "パターン", measurements: "予測と測定", positions: "ポジション（ロング/ショート）", annotations: "注釈ツール", icons: "アイコン",
};

