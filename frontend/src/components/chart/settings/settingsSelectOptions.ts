import type { SettingsSelectOption } from "./ChartSettingsControls";

export const visibilityOptions: SettingsSelectOption[] = [
  { value: "always", label: "始终显示" },
  { value: "hover", label: "鼠标移动时可见" },
  { value: "never", label: "隐藏" },
];
export const unitOptions: SettingsSelectOption[] = [
  { value: "money", label: "资金" },
  { value: "ticks", label: "点数" },
  { value: "percent", label: "百分比" },
];
export const lineStyleOptions: SettingsSelectOption[] = [
  { value: "solid", label: "实线" },
  { value: "dashed", label: "虚线" },
  { value: "dotted", label: "点线" },
];
export const alignmentOptions: SettingsSelectOption[] = [
  { value: "left", label: "左侧" },
  { value: "center", label: "居中" },
  { value: "right", label: "右侧" },
];
export const precisionOptions: SettingsSelectOption[] = [
  { value: "default", label: "系统预设" },
  { value: "0", label: "整数" },
  ...Array.from({ length: 15 }, (_, index) => ({ value: String(index + 1), label: `${index + 1}小数`, disabled: index >= 8 })),
  ...["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128", "1/320"].map((value) => ({ value, label: value, disabled: true })),
];
export const labelModeOptions: SettingsSelectOption[] = [
  { value: "hidden", label: "隐藏" },
  { value: "value", label: "值" },
  { value: "valueLine", label: "数值和线形图" },
];
