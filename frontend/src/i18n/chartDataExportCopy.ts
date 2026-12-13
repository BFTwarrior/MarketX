import type { AppLanguage } from "./localization";

type ChartDataExportCopy = {
  title: string;
  description: string;
  chart: string;
  timeFormat: string;
  iso: string;
  unix: string;
  download: string;
};

/** Export-dialog copy is separate from the ellipsis-bearing toolbar menu label. */
export const chartDataExportCopy: Record<AppLanguage, ChartDataExportCopy> = {
  zh: {
    title: "下载图表数据",
    description: "所选图表中的所有信息（包括品种和指标）都将保存为CSV文件.",
    chart: "图表", timeFormat: "时间格式 (UTC)", iso: "ISO时间格式", unix: "UNIX时间戳", download: "下载",
  },
  en: {
    title: "Export chart data",
    description: "All information from the selected chart, including symbols and indicators, will be saved to a CSV file.",
    chart: "Chart", timeFormat: "Time format (UTC)", iso: "ISO time", unix: "UNIX timestamp", download: "Download",
  },
  "zh-TW": {
    title: "下載圖表數據",
    description: "所選圖表中的所有資訊（包括商品和指標）都將儲存為CSV檔案.",
    chart: "圖表", timeFormat: "時間格式 (UTC)", iso: "ISO時間格式", unix: "UNIX時間戳", download: "下載",
  },
  ja: {
    title: "チャートデータのエクスポート",
    description: "銘柄やインジケーターを含む、選択したチャートのすべての情報をCSVファイルに保存します。",
    chart: "チャート", timeFormat: "時刻の形式 (UTC)", iso: "ISO形式", unix: "UNIXタイムスタンプ", download: "ダウンロード",
  },
  ko: {
    title: "차트 데이터 내보내기",
    description: "선택한 차트의 종목과 보조지표를 포함한 모든 정보가 CSV 파일로 저장됩니다.",
    chart: "차트",
    timeFormat: "시간 형식 (UTC)",
    iso: "ISO 시간",
    unix: "UNIX 타임스탬프",
    download: "다운로드",
  },
  vi: {
    title: "Xuất dữ liệu biểu đồ",
    description: "Tất cả thông tin từ biểu đồ đã chọn, bao gồm mã giao dịch và chỉ báo, sẽ được lưu vào tệp CSV.",
    chart: "Biểu đồ", timeFormat: "Định dạng thời gian (UTC)", iso: "Thời gian ISO", unix: "Dấu thời gian UNIX", download: "Tải xuống",
  },
};
