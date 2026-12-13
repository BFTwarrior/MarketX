import { tradeWorkspaceTranslations } from "./tradeWorkspaceTranslations";
import type { AppLanguage } from "./localization";

const en = {
  targets: (count: number) => `${count} execution ${count === 1 ? "target" : "targets"}`,
  syncing: " · syncing order…", simulator: "Simulator", simulated: "Simulated", local: "Local",
  sim: "Sim", copier: "MT5 Copier", stopLoss: "SL", takeProfit: "TP", riskReward: "R:R",
  activity: "MT5 activity", clear: "Clear", clearActivity: "Clear execution activity for this account",
  activityLabel: (account: string) => `MT5 execution activity for ${account}`,
  selectedAccount: "selected account", noActivity: "No execution activity for this account",
  selectAccount: "Select an MT5 account to view activity",
  activityDescription: "New routing results and MT5 broker acknowledgements will appear here. Cleared history stays hidden until a new event arrives.",
  selectDescription: "Broker acknowledgements, fills, rejections, and reconciliation warnings are scoped to the selected execution account.",
  noEvents: "No execution events yet.", info: "Info", warn: "Warning", error: "Error",
  mode: "Execution mode", modeTitle: (name: string) => `${name} execution mode`,
  replayDisabled: "MT5 execution is disabled during isolated replay trading",
  credentialsRequired: "Verify this user's MT5 credentials to enable MT5 mode",
  reorder: (name: string) => `Reorder ${name}. Drag or use Arrow Up and Arrow Down.`,
  reorderHint: "Drag to reorder · Arrow Up/Down", saved: "Account order saved.",
  saveError: "Account order was not saved", saveErrorDetail: "The order changed elsewhere or the execution service is unavailable. The latest server order was restored.",
  moved: (name: string, up: boolean) => `${name} moved ${up ? "up" : "down"}.`,
  manage: (name: string) => `Manage ${name}`,
};
const zh: typeof en = {
  targets: (count) => `${count} 个交易账户`, syncing: " · 正在同步顺序…", simulator: "模拟账户", simulated: "模拟交易", local: "本地",
  sim: "模拟", copier: "MT5 跟单", stopLoss: "止损", takeProfit: "止盈", riskReward: "盈亏比",
  activity: "MT5 活动", clear: "清除", clearActivity: "清除此账户的交易活动",
  activityLabel: (account) => `${account}的 MT5 交易活动`, selectedAccount: "所选账户",
  noActivity: "此账户暂无交易活动", selectAccount: "选择 MT5 账户以查看活动",
  activityDescription: "新的路由结果和 MT5 经纪商回执将显示在这里。清除的历史记录在新事件到达前保持隐藏。",
  selectDescription: "经纪商回执、成交、拒单和对账警告按所选交易账户显示。",
  noEvents: "暂无交易事件。", info: "信息", warn: "警告", error: "错误",
  mode: "交易模式", modeTitle: (name) => `${name}交易模式`, replayDisabled: "隔离回放交易期间不能使用 MT5 交易",
  credentialsRequired: "验证此用户的 MT5 凭据以启用 MT5 模式",
  reorder: (name) => `调整${name}顺序。拖动或使用上下方向键。`, reorderHint: "拖动排序 · 上下方向键",
  saved: "账户顺序已保存。", saveError: "账户顺序未保存", saveErrorDetail: "顺序已在其他位置更改，或交易服务不可用。已恢复服务器上的最新顺序。",
  moved: (name, up) => `${name}已${up ? "上移" : "下移"}。`, manage: (name) => `管理${name}`,
};

export function getTradeWorkspaceCopy(language: AppLanguage) {
  return language === "zh" ? zh : tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations]?.workspace ?? en;
}

const zhActivityTypes: Record<string, string> = {
  "order.place": "提交订单", "order.close": "平仓", "order.closeAll": "全部平仓",
  "order.modify": "修改订单", "order.cancel": "取消订单", "order.route": "订单路由", "order.copy": "复制订单",
  "command.waiting": "等待中", "command.ready": "已就绪", "command.rejected": "已拒绝",
  "command.queued": "已排队", "command.submitted": "已提交", "command.accepted": "已接受",
  "command.partially_filled": "部分成交", "command.filled": "已成交", "command.cancelled": "已取消",
  "command.failed": "失败", "command.unknown": "结果未知",
};

export function tradeActivityType(language: AppLanguage, type: string): string {
  if (language === "zh") return zhActivityTypes[type] ?? type;
  const activity: Record<string, string> | undefined = tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations]?.activity;
  return activity?.[type] ?? type;
}

export function tradeActivityMessage(language: AppLanguage, message: string): string {
  if (language !== "zh") {
    const translation = tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations];
    if (!translation) return message;
    const [closeAll, actions, counts] = translation.messages;
    if (message === "Close all sent") return closeAll;
    const ticket = /^(Close|Modify|Cancel) ticket (.+)$/.exec(message);
    if (ticket) {
      const action = actions.split("|")[["Close", "Modify", "Cancel"].indexOf(ticket[1])];
      if (language === "ja") return `チケット ${ticket[2]}を${action}`;
      if (language === "zh-TW") return `${action}單號 ${ticket[2]}`;
      if (language === "vi") return `${action} lệnh ${ticket[2]}`;
      return `주문 ${ticket[2]} ${action}`;
    }
    const routing = /^(\d+) queued, (?:(\d+) waiting, )?(\d+) rejected$/.exec(message);
    if (routing) {
      const [queued, waiting, rejected] = counts.split("|");
      const separator = language === "vi" || language === "ko" ? ", " : "，";
      return `${queued} ${routing[1]}${routing[2] === undefined ? "" : `${separator}${waiting} ${routing[2]}`}${separator}${rejected} ${routing[3]}`;
    }
    return message;
  }
  if (message === "Close all sent") return "已发送全部平仓指令";
  const ticket = /^(Close|Modify|Cancel) ticket (.+)$/.exec(message);
  if (ticket) return `${({ Close: "平仓", Modify: "修改", Cancel: "取消" } as Record<string, string>)[ticket[1]]}单号 ${ticket[2]}`;
  const routing = /^(\d+) queued, (?:(\d+) waiting, )?(\d+) rejected$/.exec(message);
  if (routing) return `已排队 ${routing[1]}${routing[2] === undefined ? "" : `，等待中 ${routing[2]}`}，已拒绝 ${routing[3]}`;
  return message;
}

const zhTradeValues: Record<string, string> = {
  buy: "买入", sell: "卖出", long: "做多", short: "做空", market: "市价",
  limit: "限价", stop: "止损单", stop_limit: "止损限价", open: "持仓中",
  pending: "待成交", partially_filled: "部分成交", filled: "已成交", cancelled: "已取消",
};

export function tradeWorkspaceValue(language: AppLanguage, value: string): string {
  const values: Record<string, string> | undefined = language === "zh" ? zhTradeValues : tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations]?.values;
  return values?.[value.toLowerCase()] ?? value;
}

const orderTicketEn = {
  title: "Order ticket", buy: "Buy", sell: "Sell", market: "Market", limit: "Limit", stop: "Stop",
  types: "Order type", direction: "Side", marketNote: "Execution price may differ from the reference quote.",
  limitNote: "Executes at the limit price or better if matched.", stopNote: "Triggers a market order when the stop price is reached.",
  simTriggerNote: "Simulated pending order. Fills are modeled from price data.",
  limitPrice: "Limit price", triggerPrice: "Stop price", sizeMode: "Sizing method",
  manualSize: "By quantity", riskSize: "By risk", quantity: "Quantity", riskPercent: "Risk budget (%)",
  protection: "Take profit / stop loss", optional: "Optional", stopLoss: "Stop loss", takeProfit: "Take profit",
  preview: "Order estimate", estimatedSize: "Estimated quantity", reference: "Reference price", notional: "Order value",
  risk: "Est. loss at stop", reward: "Est. profit at target", ratio: "Reward / risk",
  noStop: "No stop loss. Maximum loss is not estimated.", estimateNote: "Estimates exclude fees and slippage.",
  simulator: "Simulated", replay: "Replay", mt5: "MT5 account", mt5Lot: "Lots", closeAll: "Close all positions",
  closeSymbol: "Close positions for this symbol",
  confirmClose: "Confirm close all positions", cancel: "Cancel", review: "Review",
  riskAmount: "Risk amount", riskUnit: "Risk unit", money: "Money", accountBasis: "Account basis",
  equity: "Equity", balance: "Balance", balanceRisk: "Balance − risk", commission: "Commission / lot",
  commissionType: "Commission unit", currency: "Account currency", percent: "Percent",
  lotMode: "Lot sizing", automatic: "Automatic", manual: "Manual", calculatedLot: "Calculated lots", manualLot: "Manual lots",
  mt5Blocked: "Select a connected, tradable MT5 account and an available MT5 symbol.",
  replayPreparing: "Replay trading is not ready.",
  quoteUnavailable: "Waiting for a quote for this symbol.", entryInvalid: "Enter a valid price.",
  stopInvalid: "Enter a valid stop-loss price.", targetInvalid: "Enter a valid take-profit price.",
  stopDirection: "Stop loss is on the wrong side of the order price.",
  targetDirection: "Take profit is on the wrong side of the order price.",
  quantityInvalid: "Enter a valid quantity greater than zero.", stopRequired: "Add a stop loss to size by risk.",
  riskInvalid: "Enter a risk budget above 0% and up to 100% with positive equity.",
  mt5RiskInvalid: "Enter a valid risk budget.",
  mt5CommissionInvalid: "Enter a non-negative commission, or leave it blank.",
  mt5MinimumRisk: "The minimum lot exceeds the risk budget. Adjust the budget or stop loss before submitting.",
  mt5StopsTooClose: "Take profit or stop loss is closer than the broker allows.",
  mt5VolumeInvalid: "Enter lots that fit the symbol step, volume limits and available margin.",
  mt5Warning: "Check sizing, stops and symbol limits before sending.",
  simAccount: "Simulator account", replayAccount: "Replay account", mt5Unavailable: "Not connected",
};
const orderTicketZh: typeof orderTicketEn = {
  title: "下单", buy: "买入", sell: "卖出", market: "市价", limit: "限价", stop: "止损触发",
  types: "订单类型", direction: "交易方向", marketNote: "实际成交价可能与参考报价不同。",
  limitNote: "如能成交，将按限价或更优价格执行。", stopNote: "达到触发价后提交市价单。",
  simTriggerNote: "模拟挂单，依据行情数据模拟成交。",
  limitPrice: "限价", triggerPrice: "触发价", sizeMode: "下单数量计算方式",
  manualSize: "按数量", riskSize: "按风险", quantity: "数量", riskPercent: "风险预算（%）",
  protection: "止盈／止损", optional: "可选", stopLoss: "止损价", takeProfit: "止盈价",
  preview: "订单预估", estimatedSize: "预计数量", reference: "参考价", notional: "订单名义价值",
  risk: "止损预计亏损", reward: "止盈预计盈利", ratio: "盈亏比",
  noStop: "未设置止损，不估算最大亏损。", estimateNote: "预估不含手续费与滑点。",
  simulator: "模拟交易", replay: "历史回放", mt5: "MT5 账户", mt5Lot: "手", closeAll: "全部平仓",
  closeSymbol: "平仓当前品种",
  confirmClose: "确认全部平仓", cancel: "取消", review: "预览",
  riskAmount: "风险金额", riskUnit: "风险单位", money: "金额", accountBasis: "账户计算基准",
  equity: "权益", balance: "余额", balanceRisk: "余额减已承担风险", commission: "每手手续费",
  commissionType: "手续费单位", currency: "账户币种", percent: "百分比",
  lotMode: "手数计算方式", automatic: "自动", manual: "手动", calculatedLot: "计算手数", manualLot: "手动手数",
  mt5Blocked: "请选择已连接且可交易的 MT5 账户和可用品种。",
  replayPreparing: "回放交易尚未就绪。",
  quoteUnavailable: "正在等待当前品种报价。", entryInvalid: "请输入有效价格。",
  stopInvalid: "请输入有效的止损价。", targetInvalid: "请输入有效的止盈价。",
  stopDirection: "止损价与下单方向不符。", targetDirection: "止盈价与下单方向不符。",
  quantityInvalid: "请输入大于零的有效数量。", stopRequired: "按风险计算数量时需要设置止损。",
  riskInvalid: "账户权益需为正，风险预算须大于 0% 且不超过 100%。",
  mt5RiskInvalid: "请输入有效的风险预算。",
  mt5CommissionInvalid: "手续费须为非负数，也可以留空。",
  mt5MinimumRisk: "最小手数已超过风险预算。请调整风险预算或止损后再提交。",
  mt5StopsTooClose: "止盈或止损距离小于经纪商允许的最小距离。",
  mt5VolumeInvalid: "手数须符合品种步长、手数限制和可用保证金。",
  mt5Warning: "提交前请核对手数、止盈止损及品种限制。",
  simAccount: "模拟账户", replayAccount: "回放账户", mt5Unavailable: "未连接",
};
export function getOrderTicketCopy(language: AppLanguage) {
  return language === "zh" ? orderTicketZh : tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations]?.ticket ?? orderTicketEn;
}

const mt5ConfirmEn = {
  orderTitle: "Confirm MT5 order", closeTitle: "Close positions for this symbol",
  closeDetail: (symbol: string) => `Send a command to close positions only for ${symbol}.`,
  brokerNote: "Live positions update only after the broker execution result is received.",
  changed: "The order no longer meets the current limits. Cancel and review the ticket again.",
  send: "Send to MT5", account: "Account", symbol: "Symbol", side: "Side",
  type: "Type", volume: "Lots", entry: "Order price",
};
const mt5ConfirmZh: typeof mt5ConfirmEn = {
  orderTitle: "确认 MT5 订单", closeTitle: "确认平仓当前品种",
  closeDetail: (symbol) => `只向 MT5 发送 ${symbol} 的平仓指令，不影响其他品种。`,
  brokerNote: "收到经纪商执行结果后，工作台才会更新持仓。",
  changed: "订单已不符合当前条件，请取消后重新核对下单面板。",
  send: "发送至 MT5", account: "账户", symbol: "品种", side: "方向",
  type: "订单类型", volume: "手数", entry: "委托价格",
};
export function getMt5TicketConfirmCopy(language: AppLanguage) {
  return { ...getOrderTicketCopy(language), ...(language === "zh" ? mt5ConfirmZh : tradeWorkspaceTranslations[language as keyof typeof tradeWorkspaceTranslations]?.confirm ?? mt5ConfirmEn) };
}
