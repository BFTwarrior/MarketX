/**
 * Chinese copy for the TradingView-parity alert panel and composer.
 *
 * Kept in its own catalog so the alert strings are easy to review against the
 * TradingView captures without touching the legacy A–H / I–P / Q–Z catalogs.
 */
export const ZH_ALERT_COPY: Readonly<Record<string, string>> = {
  // Panel chrome
  "Log": "日志",
  "Sort": "排序",
  "More": "更多",
  "Search alerts": "搜索警报",
  "No alerts found.": "未找到警报。",
  "When your conditions are met, we'll notify you immediately. Create an alert to get started.":
    "当满足您的条件时，警报会立即通知您。创建警报以开始。",
  "Triggered alerts and alert history will appear here.": "触发的警报和警报历史会显示在这里。",
  "Delete all alerts?": "删除全部警报？",
  "This removes all active alerts.": "这会删除全部进行中的警报。",
  "Delete all": "全部删除",
  "Clear log": "清除日志",
  "Open settings": "打开设置",
  "Alert creation is disabled during Replay": "回放期间不可创建警报",
  "Create an alert to get started.": "创建警报以开始。",

  // Alert rows
  "Only once": "仅一次",
  "Repeating": "重复",
  "Repeating (once per minute)": "重复（每分钟一次）",
  "No expiry": "不限制",
  "No limit": "不限制",
  "Triggered": "已触发",
  "Expired": "已过期",
  "History": "历史",
  "Enable alert": "启用警报",
  "Disable alert": "停用警报",
  "Delete alert": "删除警报",

  // Condition row
  "Crossing": "穿过",
  "Crossing up": "向上穿越",
  "Crossing down": "向下穿越",
  "Above": "大于",
  "Below": "小于",
  "Add condition": "添加条件",
  "Remove condition": "删除条件",
  "Multiple conditions are not available while editing": "编辑时不可添加多个条件",
  "Each condition is checked against the live price": "每个条件都会与最新价格比较",
  "Drawing target": "绘图对象",

  // Trigger / expiry / message
  "Trigger": "触发",
  "End of day": "当天结束",
  "1 week": "1 周",
  "1 month": "1 个月",
  "Custom date": "自定义日期",
  "Message": "消息",
  "Copy message": "复制消息",
  "Edit alert": "编辑警报",
  "Increase price": "提高价格",
  "Decrease price": "降低价格",
  "Pop out alert": "浮出警报",
  "Pop out to a separate window (not implemented)": "浮出为独立窗口（暂未实现）",
  "Generated from the condition": "根据条件自动生成",
  "Save": "保存",

  // Notifications
  "App popup": "App 弹窗",
  "Popup": "弹窗",
  "Sound": "声音",
  "Email": "电子邮件",
  "Plain-text email": "纯文本邮件",
  "Push": "推送",
  "Push…": "推送中…",
  "Push unavailable": "推送不可用",
  "Push not configured": "推送未配置",
  "Push blocked": "推送被阻止",
  "Browser": "浏览器",
  "Browser blocked": "浏览器已阻止",
  "Browser unavailable": "浏览器不可用",
  "Telegram · not connected": "Telegram · 未连接",
  "Discord · not connected": "Discord · 未连接",
  "Notification schedule: 24/7": "通知时间：全天候（24/7）",

  // Validation
  "Choose a market symbol first.": "请先选择交易品种。",
  "Enter a target price greater than zero.": "请输入大于 0 的目标价格。",
  "Choose a custom expiry date in the future.": "请选择未来的自定义到期时间。",
  "Choose an alert expiry.": "请选择到期时间。",
  "Choose an alert expiry in the future.": "请选择未来的到期时间。",
  "The alert could not be saved.": "警报保存失败。",
  "None": "无",
};
