import type { AppLanguage } from "@/i18n/localization";
import { CHART_TIME_ZONE_OPTIONS, chartCityName } from "../chartTimeZones";
import { formatUtcOffset, isSupportedChartTimeZone } from "../chartTimeNavigation";
import { chartSettingsCopy } from "./chartSettingsCopy";
import type { SettingsSelectOption } from "./ChartSettingsControls";

const utcNames = {
  zh: "世界统一时间", en: "Coordinated Universal Time", ja: "協定世界時",
  ko: "협정 세계시", vi: "Giờ Phối hợp Quốc tế", "zh-TW": "世界統一時間",
};

export function settingsTimeZones(language: AppLanguage, selected: string, now = new Date()) {
  const options: SettingsSelectOption[] = CHART_TIME_ZONE_OPTIONS.map(({ id, label }) => {
    if (id === "UTC") return { value: id, label: utcNames[language] };
    if (id === "exchange") return { value: id, label: chartSettingsCopy(language, "交易所") };
    const city = chartCityName(id, label, language);
    if (!isSupportedChartTimeZone(id)) return { value: id, label: city, disabled: true };
    return { value: id, label: "(" + formatUtcOffset(now, id) + ") " + city };
  });
  // Preserve valid custom zones loaded from the workspace or a saved template.
  if (!options.some(({ value }) => value === selected) && isSupportedChartTimeZone(selected)) {
    options.push({ value: selected, label: selected });
  }
  return options;
}
