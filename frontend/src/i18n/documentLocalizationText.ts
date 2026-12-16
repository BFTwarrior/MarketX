import { translateEnglishCopy } from "./localization";
import type { AppLanguage } from "./localization";
import { ZH_LEGACY_VI_SOURCE_COPY } from "./zhLegacyVietnameseCopy";
import { ALERT_COPY } from "./alertCopy";
import { EN_UI_COPY } from "./documentLocalizationEnCopy";
import { VI_UI_COPY } from "./documentLocalizationViCopy";
import { ZH_UI_COPY } from "./documentLocalizationZhCopy";

type Pattern = readonly [RegExp, (...matches: string[]) => string];

const VI_PATTERNS: readonly Pattern[] = [
  [/^Active \((\d+)\)$/, (count) => `Đang hoạt động (${count})`],
  [/^Triggered \((\d+)\)$/, (count) => `Đã kích hoạt (${count})`],
  [/^Expired \((\d+)\)$/, (count) => `Đã hết hạn (${count})`],
  [/^History \((\d+)\)$/, (count) => `Lịch sử (${count})`],
  [/^Object Tree \((\d+)\)$/, (count) => `Cây đối tượng (${count})`],
  [/^(\d+) instruments$/, (count) => `${count} công cụ giao dịch`],
  [/^(\d+) recent events · newest first$/, (count) => `${count} sự kiện gần đây · mới nhất trước`],
  [/^(\d+) closed$/, (count) => `${count} đã đóng`],
  [/^(\d+) analyzed trades$/, (count) => `${count} giao dịch đã phân tích`],
  [/^(\d+) trades$/, (count) => `${count} giao dịch`],
  [/^(\d+) execution target$/, (count) => `${count} tài khoản khớp lệnh`],
  [/^(\d+) execution targets$/, (count) => `${count} tài khoản khớp lệnh`],
  [/^Market data (.+)$/, (status) => `Dữ liệu thị trường ${translateCore(status) ?? status}`],
  [/^Reorder (.+)\. Drag or use Arrow Up and Arrow Down\.$/, (value) => `Sắp xếp lại ${value}. Kéo hoặc dùng phím Mũi tên Lên và Xuống.`],
  [/^Close (.+)$/, (value) => `Đóng ${translateCore(value) ?? value}`],
  [/^Remove (.+) from watchlist$/, (value) => `Xóa ${value} khỏi danh sách theo dõi`],
  [/^Add (.+) to watchlist$/, (value) => `Thêm ${value} vào danh sách theo dõi`],
  [/^Rename (.+)$/, (value) => `Đổi tên ${value}`],
  [/^Delete (.+)$/, (value) => `Xóa ${value}`],
  [/^Move (.+) up$/, (value) => `Di chuyển ${value} lên`],
  [/^Move (.+) down$/, (value) => `Di chuyển ${value} xuống`],
  [/^Section for (.+)$/, (value) => `Phần của ${value}`],
  [/^Chart (\d+), active$/, (slot) => `Biểu đồ ${slot}, đang hoạt động`],
  [/^Chart (\d+)$/, (slot) => `Biểu đồ ${slot}`],
];

const ZH_PATTERNS: readonly Pattern[] = [
  [/^Active \((\d+)\)$/, (count) => `进行中（${count}）`],
  [/^Triggered \((\d+)\)$/, (count) => `已触发（${count}）`],
  [/^Expired \((\d+)\)$/, (count) => `已过期（${count}）`],
  [/^History \((\d+)\)$/, (count) => `历史记录（${count}）`],
  [/^Object Tree \((\d+)\)$/, (count) => `对象树（${count}）`],
  [/^(\d+) instruments$/, (count) => `${count} 个交易品种`],
  [/^(\d+) recent events · newest first$/, (count) => `最近 ${count} 条事件 · 最新在前`],
  [/^(\d+) closed$/, (count) => `${count} 笔已平仓`],
  [/^(\d+) analyzed trades$/, (count) => `已分析 ${count} 笔交易`],
  [/^(\d+) trades$/, (count) => `${count} 笔交易`],
  [/^(\d+) execution target$/, (count) => `${count} 个执行账户`],
  [/^(\d+) execution targets$/, (count) => `${count} 个执行账户`],
  [/^Market data (.+)$/, (status) => {
    const localizedStatus: Record<string, string> = {
      connected: "已连接",
      connecting: "连接中",
      disconnected: "已断开",
      degraded: "不稳定",
      error: "错误",
      loading: "加载中",
    };
    return `市场数据${localizedStatus[status.toLowerCase()] ?? ` ${status}`}`;
  }],
  [/^Reorder (.+)\. Drag or use Arrow Up and Arrow Down\.$/, (value) => `重新排序${value}。拖动或使用上、下方向键。`],
  [/^Close (.+)$/, (value) => `关闭${ZH_UI_COPY[value] ?? value}`],
  [/^Remove (.+) from watchlist$/, (value) => `从自选列表中移除${value}`],
  [/^Add (.+) to watchlist$/, (value) => `将${value}添加到自选列表`],
  [/^Rename (.+)$/, (value) => `重命名${value}`],
  [/^Delete (.+)$/, (value) => `删除${value}`],
  [/^Move (.+) up$/, (value) => `将${value}上移`],
  [/^Move (.+) down$/, (value) => `将${value}下移`],
  [/^Section for (.+)$/, (value) => `${value}所在分组`],
  [/^Chart (\d+), active$/, (slot) => `图表 ${slot}，当前活动`],
  [/^Chart (\d+)$/, (slot) => `图表 ${slot}`],
];

function translateCore(source: string): string | null {
  const exact = VI_UI_COPY[source];
  if (exact) return exact;
  for (const [pattern, render] of VI_PATTERNS) {
    const match = pattern.exec(source);
    if (match) return render(...match.slice(1));
  }
  return null;
}

/**
 * Resolve legacy panel copy for any interface language.
 *
 * Panels still carry English source strings from the app's bilingual era. The
 * typed catalogue wins (it holds every shipped language), then the compatibility
 * dictionaries and pattern tables fill the gaps. Keeping the order here is why
 * the alert panels no longer branch on `language === "zh"`.
 */
export function translateLegacyCopy(
  language: AppLanguage,
  source: string,
): string {
  const guideSource = normalizeEaGuideSource(source.trim());
  if (Object.hasOwn(EA_GUIDE_CHINESE_COPY, guideSource)) {
    return translateDocumentText(language, source);
  }
  const catalogCopy = translateEnglishCopy(language, source);
  if (catalogCopy !== null && catalogCopy !== undefined) return catalogCopy;
  const alertCopy = ALERT_COPY[source];
  if (alertCopy) {
    if (language === "zh-TW") return alertCopy[0];
    if (language === "ja") return alertCopy[1];
    if (language === "vi") return alertCopy[2];
    if (language === "ko") return alertCopy[3];
  }
  return translateDocumentText(language, source);
}

const EA_GUIDE_CHINESE_COPY: Readonly<Record<string, string>> = {
  "Hướng dẫn cài MarketXExecutionEA": "MarketXExecutionEA 安装指南",
  "Tải MarketXExecutionEA.ex5": "下载 MarketXExecutionEA.ex5",
  "Kéo MarketXExecutionEA vào đúng một chart trong terminal.": "将 MarketXExecutionEA 拖到终端中的一个图表上。",
};

function normalizeEaGuideSource(source: string): string {
  const normalized = source.replace(/\b[A-Za-z][A-Za-z0-9]*ExecutionEA\b/g, "MarketXExecutionEA");
  return Object.hasOwn(EA_GUIDE_CHINESE_COPY, normalized) ? normalized : source;
}

export function translateDocumentText(
  language: AppLanguage,
  source: string,
): string {
  const leading = source.match(/^\s*/)?.[0] ?? "";
  const trailing = source.match(/\s*$/)?.[0] ?? "";
  const core = normalizeEaGuideSource(source.trim());
  const translated =
    language === "vi"
      ? translateCore(core)
      : language === "zh"
        ? translateChineseCore(core)
        : language === "zh-TW" || language === "ja"
          ? translateEnglishCopy(language, core)
          : EN_UI_COPY[core] ?? null;
  if (translated !== null) return `${leading}${translated}${trailing}`;
  return core === source.trim() ? source : `${leading}${core}${trailing}`;
}

function translateChineseCore(source: string): string | null {
  const vietnameseSource = EA_GUIDE_CHINESE_COPY[source] ?? ZH_LEGACY_VI_SOURCE_COPY[source];
  if (vietnameseSource) return vietnameseSource;
  const englishSource = EN_UI_COPY[source] ?? source;
  const exact = ZH_UI_COPY[englishSource];
  if (exact) return exact;
  for (const [pattern, render] of ZH_PATTERNS) {
    const match = pattern.exec(source);
    if (match) return render(...match.slice(1));
  }
  return null;
}
