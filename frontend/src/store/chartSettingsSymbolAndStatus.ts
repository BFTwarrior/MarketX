import { isRecord } from "@/utils/isRecord";
import {
  DEFAULT_BEAR,
  DEFAULT_BULL,
  DEFAULT_CHART_SETTINGS,
} from "./chartSettingsDefaults";
import {
  boolOr,
  numberOr,
  colorOr,
  enumOr,
  pairFrom,
} from "./chartSettingsValueSanitizers";
import {
  CHART_CHART_STYLES,
  type ChartSettings,
} from "./chartSettingsTypes";

export function sanitizeSymbolSettings(value: unknown): ChartSettings["symbol"] {
  const symbol = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.symbol;
  const legacyUp = colorOr(symbol.upColor, DEFAULT_BULL);
  const legacyDown = colorOr(symbol.downColor, DEFAULT_BEAR);
  const body = pairFrom(symbol.body, { up: legacyUp, down: legacyDown });
  const border = pairFrom(symbol.border, body);
  const wick = pairFrom(symbol.wick, body);
  return {
    style: enumOr(symbol.style, defaults.style, CHART_CHART_STYLES),
    colorByPreviousClose: boolOr(symbol.colorByPreviousClose, defaults.colorByPreviousClose),
    bodyVisible: boolOr(symbol.bodyVisible, defaults.bodyVisible),
    body,
    borderVisible: boolOr(symbol.borderVisible, defaults.borderVisible),
    border,
    wickVisible: boolOr(symbol.wickVisible, defaults.wickVisible),
    wick,
    upColor: body.up,
    downColor: body.down,
    sessionMode: enumOr(symbol.sessionMode, defaults.sessionMode, ["regular", "extended", "all"]),
    contractAdjustment: boolOr(symbol.contractAdjustment, defaults.contractAdjustment),
    dividendAdjustment: boolOr(symbol.dividendAdjustment, defaults.dividendAdjustment),
  };
}

export function sanitizeStatusSettings(value: unknown): ChartSettings["status"] {
  const status = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.status;
  return {
    logoVisible: boolOr(status.logoVisible, defaults.logoVisible),
    titleVisible: boolOr(status.titleVisible, defaults.titleVisible),
    titleMode: enumOr(status.titleMode, defaults.titleMode, ["name", "symbol", "full"]),
    valuesVisible: boolOr(status.valuesVisible, defaults.valuesVisible),
    changeValuesVisible: boolOr(status.changeValuesVisible, defaults.changeValuesVisible),
    volumeVisible: boolOr(status.volumeVisible, defaults.volumeVisible),
    lastDayChangeVisible: boolOr(status.lastDayChangeVisible, defaults.lastDayChangeVisible),
    buySellButtonsVisible: boolOr(status.buySellButtonsVisible, defaults.buySellButtonsVisible),
    backgroundVisible: boolOr(status.backgroundVisible, defaults.backgroundVisible),
    backgroundOpacity: numberOr(status.backgroundOpacity, defaults.backgroundOpacity, 0, 1),
  };
}
