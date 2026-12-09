import type { ConnectionStatus } from "@/types";

const ZH: Record<ConnectionStatus, string> = {
  disconnected: "已断开", connecting: "正在连接", connected: "已连接", reconnecting: "正在重新连接", error: "连接失败",
};
const TW: Record<ConnectionStatus, string> = {
  disconnected: "已中斷", connecting: "連線中", connected: "已連線", reconnecting: "重新連線中", error: "連線失敗",
};
export function connectionBadgeLabel(status: ConnectionStatus, english: string, language: string): string {
  return language === "zh-TW" ? TW[status] : language.startsWith("zh") ? ZH[status] : english;
}
