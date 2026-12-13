import { describe, expect, it } from "vitest";
import {
  getMt5TicketConfirmCopy,
  getOrderTicketCopy,
  getTradeWorkspaceCopy,
  tradeActivityMessage,
  tradeActivityType,
  tradeWorkspaceValue,
} from "./tradeWorkspaceCopy";
import type { AppLanguage } from "./localization";

const cases: Array<{
  language: AppLanguage;
  ticket: string;
  error: string;
  confirm: string;
  buy: string;
  activity: string;
  closeAll: string;
}> = [
  { language: "zh-TW", ticket: "下單", error: "請輸入有效價格。", confirm: "確認 MT5 訂單", buy: "買入", activity: "提交訂單", closeAll: "已傳送全部平倉指令" },
  { language: "ja", ticket: "注文パネル", error: "有効な価格を入力してください。", confirm: "MT5 注文の確認", buy: "買い", activity: "注文を発注", closeAll: "全決済指示を送信しました" },
  { language: "vi", ticket: "Phiếu đặt lệnh", error: "Nhập giá hợp lệ.", confirm: "Xác nhận lệnh MT5", buy: "Mua", activity: "Đặt lệnh", closeAll: "Đã gửi lệnh đóng tất cả vị thế" },
  { language: "ko", ticket: "주문 패널", error: "유효한 가격을 입력하세요.", confirm: "MT5 주문 확인", buy: "매수", activity: "주문 제출", closeAll: "전체 청산 명령을 전송했습니다" },
];

describe("trade workspace translations", () => {
  for (const { language, ticket, error, confirm, buy, activity, closeAll } of cases) {
    it(`provides complete, usable ${language} copy and interpolation`, () => {
      const workspace = getTradeWorkspaceCopy(language);
      const order = getOrderTicketCopy(language);
      const confirmation = getMt5TicketConfirmCopy(language);
      for (const [actual, english, count] of [
        [workspace, getTradeWorkspaceCopy("en"), 34],
        [order, getOrderTicketCopy("en"), 77],
        [confirmation, getMt5TicketConfirmCopy("en"), 89],
      ] as const) {
        expect(Object.keys(actual).sort()).toEqual(Object.keys(english).sort());
        expect(Object.keys(actual)).toHaveLength(count);
        for (const value of Object.values(actual)) {
          if (typeof value === "string") expect(value.trim()).not.toBe("");
          else expect(typeof value).toBe("function");
        }
      }
      expect(order.title).toBe(ticket);
      expect(order.entryInvalid).toBe(error);
      expect(confirmation.orderTitle).toBe(confirm);
      expect(confirmation.title).toBe(ticket);
      expect(tradeWorkspaceValue(language, "BUY")).toBe(buy);
      expect(tradeActivityType(language, "order.place")).toBe(activity);
      expect(tradeActivityMessage(language, "Close all sent")).toBe(closeAll);
      expect(workspace.targets(42)).toContain("42");
      expect(workspace.activityLabel("Account42")).toContain("Account42");
      expect(workspace.modeTitle("Account42")).toContain("Account42");
      expect(workspace.reorder("Account42")).toContain("Account42");
      expect(workspace.manage("Account42")).toContain("Account42");
      expect(workspace.moved("Account42", true)).toContain("Account42");
      expect(workspace.moved("Account42", false)).toContain("Account42");
      expect(workspace.moved("Account42", true)).not.toBe(workspace.moved("Account42", false));
      expect(confirmation.closeDetail("EURUSD")).toContain("EURUSD");
      for (const action of ["Close", "Modify", "Cancel"]) {
        const message = tradeActivityMessage(language, `${action} ticket T-123`);
        expect(message).toContain("T-123");
        expect(message).not.toBe(`${action} ticket T-123`);
      }
      const withWaiting = tradeActivityMessage(language, "12 queued, 3 waiting, 4 rejected");
      expect(withWaiting).toContain("12");
      expect(withWaiting).toContain("3");
      expect(withWaiting).toContain("4");
      const withoutWaiting = tradeActivityMessage(language, "12 queued, 4 rejected");
      expect(withoutWaiting).toContain("12");
      expect(withoutWaiting).toContain("4");
      expect(withoutWaiting).not.toBe("12 queued, 4 rejected");
      expect(tradeActivityType(language, "unknown.type")).toBe("unknown.type");
      expect(tradeActivityMessage(language, "Unknown message")).toBe("Unknown message");
      expect(tradeWorkspaceValue(language, "Unknown Value")).toBe("Unknown Value");
      for (const type of ["order.place", "order.close", "order.closeAll", "order.modify", "order.cancel", "order.route", "order.copy", "command.waiting", "command.ready", "command.rejected", "command.queued", "command.submitted", "command.accepted", "command.partially_filled", "command.filled", "command.cancelled", "command.failed", "command.unknown"]) {
        expect(tradeActivityType(language, type)).not.toBe(type);
      }
      for (const value of ["buy", "sell", "long", "short", "market", "limit", "stop", "stop_limit", "open", "pending", "partially_filled", "filled", "cancelled"]) {
        expect(tradeWorkspaceValue(language, value)).not.toBe(value);
      }
    });
  }

  it("preserves English and simplified Chinese behavior", () => {
    expect(getOrderTicketCopy("en").title).toBe("Order ticket");
    expect(getOrderTicketCopy("zh").title).toBe("下单");
    expect(tradeActivityMessage("en", "Close ticket 42")).toBe("Close ticket 42");
    expect(tradeActivityMessage("zh", "Close ticket 42")).toBe("平仓单号 42");
    expect(tradeWorkspaceValue("en", "BUY")).toBe("BUY");
    expect(tradeWorkspaceValue("zh", "BUY")).toBe("买入");
  });
});
