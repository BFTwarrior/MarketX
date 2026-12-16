"use client";

import {
  alignmentOptions, labelModeOptions, lineStyleOptions, precisionOptions, unitOptions, visibilityOptions,
} from "./settingsSelectOptions";
import type { IChartApi } from "lightweight-charts";
import { currentPriceToBarRatio } from "../chartPriceRatioLock";
import type { SymbolSettingsKind } from "./symbolSettings";
import type { MarketQuote } from "@/types";
import type { ReactNode } from "react";
import styles from "./settingsReference.module.css";
import type { ChartSettings, ChartSettingsTab } from "@/store/chartSettingsStore";
import {
  SettingsCandleColorRow,
  SettingsCheckbox,
  SettingsColor,
  SettingsColorPair,
  SettingsGroup,
  SettingsGridLineRow,
  SettingsNumber,
  SettingsSelect,
  SettingsDataAdjustment,
  SettingsSlider,
  type SettingsCopy,
  type SettingsSelectOption,
} from "./ChartSettingsControls";

export type UpdateChartSettings = <K extends keyof ChartSettings>(
  section: K,
  patch: Partial<ChartSettings[K]>,
) => void;

type TabContentProps = {
  kind: SymbolSettingsKind;
  chart?: IChartApi | null;
  quote?: MarketQuote;
  hasDayChange?: boolean;
  draft: ChartSettings;
  update: UpdateChartSettings;
  copy: SettingsCopy;
  timeZoneOptions: readonly SettingsSelectOption[];
};

// A disabled fieldset also blocks nested number fields, picker triggers and keyboard activation.
function Unavailable({ children }: { children: ReactNode }) {
  return <fieldset disabled className={styles.unavailable}>{children}</fieldset>;
}

function SymbolSettingsTab({ draft, update, copy, timeZoneOptions, kind }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="K线图" copy={copy}>
        <SettingsCheckbox disabled label="K线颜色基于前一收盘价" checked={false} onChange={(value) => update("symbol", { colorByPreviousClose: value })} copy={copy} />
        <SettingsCandleColorRow
          label="主体"
          enabled={draft.symbol.bodyVisible}
          pair={draft.symbol.body}
          onToggle={(bodyVisible) => update("symbol", { bodyVisible })}
          onChange={(patch) => update("symbol", {
            body: { ...draft.symbol.body, ...patch },
            ...(patch.up ? { upColor: patch.up } : {}),
            ...(patch.down ? { downColor: patch.down } : {}),
          })}
          copy={copy}
        />
        <SettingsCandleColorRow label="边框" enabled={draft.symbol.borderVisible} pair={draft.symbol.border} onToggle={(borderVisible) => update("symbol", { borderVisible })} onChange={(patch) => update("symbol", { border: { ...draft.symbol.border, ...patch } })} copy={copy} />
        <SettingsCandleColorRow label="影线" enabled={draft.symbol.wickVisible} pair={draft.symbol.wick} onToggle={(wickVisible) => update("symbol", { wickVisible })} onChange={(patch) => update("symbol", { wick: { ...draft.symbol.wick, ...patch } })} copy={copy} />
      </SettingsGroup>
      <SettingsGroup title="数据修改" copy={copy}>
        {kind === "stock" && (
          <>
            <SettingsSelect
              label="时段"
              value={draft.symbol.sessionMode}
              options={[
                { value: "regular", label: "正常" },
                { value: "extended", label: "扩展交易时段" },
                { value: "all", label: "全部交易时段" },
              ]}
              copy={copy}
              compact
              disabled
            />
            <SettingsDataAdjustment label={copy("调整股息数据")} checked={draft.symbol.dividendAdjustment} />
          </>
        )}
        {(kind === "continuous" || kind === "dated") && (
          <SettingsDataAdjustment label={copy("使用结算价作为日图收盘价")} checked={false} />
        )}
        {kind === "continuous" && (
          <SettingsDataAdjustment label={copy("根据合约变更调整")} checked={draft.symbol.contractAdjustment} />
        )}
        <SettingsSelect
          label="精确度"
          value={String(draft.scales.precision)}
          options={precisionOptions}
          onChange={(value) => update("scales", {
            precision: value === "default" || value.includes("/") ? value as ChartSettings["scales"]["precision"] : Number(value),
          })}
          copy={copy}
          compact
        />
        <SettingsSelect label="时区" longMenu value={draft.scales.timeZone} options={timeZoneOptions} onChange={(timeZone) => update("scales", { timeZone })} copy={copy} compact />
      </SettingsGroup>
    </>
  );
}

function StatusSettingsTab({ draft, update, copy, hasDayChange }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="商品" copy={copy}>
        <SettingsCheckbox label="标识" checked={draft.status.logoVisible} onChange={(value) => update("status", { logoVisible: value })} copy={copy} />
        <div className={styles.inline}>
          <SettingsCheckbox label="标题" checked={draft.status.titleVisible} onChange={(value) => update("status", { titleVisible: value })} copy={copy} />
          <SettingsSelect disabled={!draft.status.titleVisible} label="标题显示" value={draft.status.titleMode} options={[
          { value: "name", label: "商品" }, { value: "symbol", label: "代码" }, { value: "full", label: "名称和代码" },
        ]} onChange={(value) => update("status", { titleMode: value as ChartSettings["status"]["titleMode"] })} copy={copy} />
        </div>
        <SettingsCheckbox label="图表值" checked={draft.status.valuesVisible} onChange={(value) => update("status", { valuesVisible: value })} copy={copy} />
        <SettingsCheckbox label="K线变化值" checked={draft.status.changeValuesVisible} onChange={(value) => update("status", { changeValuesVisible: value })} copy={copy} />
        <SettingsCheckbox label="成交量" checked={draft.status.volumeVisible} onChange={(value) => update("status", { volumeVisible: value })} copy={copy} />
        <SettingsCheckbox disabled={!hasDayChange} label="最后一天变化值" checked={!!hasDayChange && draft.status.lastDayChangeVisible} onChange={(value) => update("status", { lastDayChangeVisible: value })} copy={copy} />

        <SettingsCheckbox hint="图表上直接显示买入和卖出按钮" disabled label="买/卖按钮" checked={false} onChange={(value) => update("status", { buySellButtonsVisible: value })} copy={copy} />
        <div className={styles.inline}>
          <SettingsCheckbox label="背景" checked={draft.status.backgroundVisible} onChange={(value) => update("status", { backgroundVisible: value })} copy={copy} />
          <SettingsSlider disabled={!draft.status.backgroundVisible} label="背景不透明度" value={Math.round(draft.status.backgroundOpacity * 100)} onChange={(value) => update("status", { backgroundOpacity: value / 100 })} min={0} max={100} copy={copy} />
        </div>
      </SettingsGroup>
    </>
  );
}

function ScalesSettingsTab({ draft, update, copy, quote, chart }: TabContentProps) {
  const hasPrevious = Number.isFinite(quote?.prevClose);
  const hasRange = Number.isFinite(quote?.high) && Number.isFinite(quote?.low);
  const hasBook = Number.isFinite(quote?.bid) && Number.isFinite(quote?.ask);
  const { scales } = draft;
  const liveRatio = chart && !scales.lockPriceToBarRatio ? currentPriceToBarRatio(chart) : null;
  const canLock = liveRatio != null && liveRatio >= 0.01 && liveRatio <= 99999;
  const markerMode = !scales.currentPriceMarkerVisible ? "hidden"
    : scales.symbolCodeMode === "name" ? "name"
    : scales.currentPriceLineVisible ? "valueLine" : "value";
  return (
    <>
      <SettingsGroup title="价格坐标" copy={copy}>
        <Unavailable>
          <SettingsSelect label="货币和单位" value={draft.scales.currencyVisibility} options={visibilityOptions} onChange={(value) => update("scales", { currencyVisibility: value as ChartSettings["scales"]["currencyVisibility"] })} copy={copy} />
        </Unavailable>
        <Unavailable>
          <SettingsSelect label="坐标模式（A和L）" value={draft.scales.autoLogButtonsVisibility} options={visibilityOptions} onChange={(value) => update("scales", { autoLogButtonsVisibility: value as ChartSettings["scales"]["autoLogButtonsVisibility"] })} copy={copy} />
        </Unavailable>
        <div className={styles.inline}>
          <SettingsCheckbox
            label="锁定价格对K线比例"
            checked={scales.lockPriceToBarRatio}
            disabled={!scales.lockPriceToBarRatio && !canLock}
            onChange={(lockPriceToBarRatio) => update("scales", {
              lockPriceToBarRatio,
              ...(lockPriceToBarRatio && canLock ? { lockedPriceToBarRatio: Number(liveRatio.toFixed(6)) } : {}),
            })}
            copy={copy}
          />
          <SettingsNumber disabled={!draft.scales.lockPriceToBarRatio} label="锁定比例" value={canLock ? Number(liveRatio.toFixed(6)) : scales.lockedPriceToBarRatio} onChange={(value) => update("scales", { lockedPriceToBarRatio: value })} min={0.01} max={99999} step={0.000001} copy={copy} />
        </div>
        <SettingsSelect label="坐标放置" value={draft.scales.axisPosition} options={[{ value: "auto", label: "自动" }, { value: "left", label: "左侧" }, { value: "right", label: "右侧" }]} onChange={(value) => update("scales", { axisPosition: value as ChartSettings["scales"]["axisPosition"] })} copy={copy} />
      </SettingsGroup>
      <SettingsGroup title="价格标签和价格线" copy={copy}>
        <SettingsCheckbox label="无重叠标签" checked={draft.scales.noOverlapLabels} onChange={(value) => update("scales", { noOverlapLabels: value })} copy={copy} />
        <SettingsCheckbox label="加号按钮" checked={draft.scales.plusButtonVisible} onChange={(value) => update("scales", { plusButtonVisible: value })} copy={copy} />
        <SettingsCheckbox label="当前K线结束倒计时" checked={draft.scales.barCountdownVisible} onChange={(value) => update("scales", { barCountdownVisible: value })} copy={copy} />
        <div className={styles.inline}>
          <SettingsSelect label="商品代码" value={markerMode} options={[{ value: "name", label: "名称" }, { value: "value", label: "值" }, { value: "valueLine", label: "数值和线形图" }, { value: "hidden", label: "隐藏" }]} onChange={(value) => update("scales", {
            symbolCodeMode: value as ChartSettings["scales"]["symbolCodeMode"],
            currentPriceMarkerVisible: value !== "hidden",
            currentPriceLineVisible: value === "valueLine",
          })} copy={copy} />
          <Unavailable>
          <SettingsColorPair label="商品代码颜色" pair={draft.scales.symbolCodeColors} onChange={(patch) => update("scales", { symbolCodeColors: { ...draft.scales.symbolCodeColors, ...patch } })} copy={copy} />
        </Unavailable>
        </div>
        <Unavailable>
          <SettingsSelect label="高低点数值" value={draft.scales.highLowValueMode} options={[{ value: "pricePercent", label: "价格和百分比值" }, { value: "scale", label: "根据坐标值" }]} onChange={(value) => update("scales", { highLowValueMode: value as ChartSettings["scales"]["highLowValueMode"] })} copy={copy} />
        </Unavailable>
        <div className={styles.inline}>
          <SettingsCheckbox disabled={!hasPrevious} label="前收标签" checked={draft.scales.previousCloseLabelVisible} onChange={(value) => update("scales", { previousCloseLabelVisible: value })} copy={copy} />
          <SettingsCheckbox disabled={!hasPrevious} label="前收线" checked={draft.scales.previousCloseLineVisible} onChange={(value) => update("scales", { previousCloseLineVisible: value })} copy={copy} />
        </div>
        <fieldset className={styles.inline} disabled={!hasRange}>
          <SettingsSelect label="高点和低点" value={draft.scales.highLowMode} options={labelModeOptions} onChange={(value) => update("scales", { highLowMode: value as ChartSettings["scales"]["highLowMode"], highLowLineVisible: value === "valueLine" })} copy={copy} />
          <SettingsColorPair label="高低点颜色" pair={draft.scales.highLowColors} onChange={(patch) => update("scales", { highLowColors: { ...draft.scales.highLowColors, ...patch } })} copy={copy} />
        </fieldset>
        <fieldset className={styles.inline} disabled={!hasBook}>
          <SettingsSelect label="Bid和Ask" value={draft.scales.bidAskMode} options={labelModeOptions} onChange={(value) => update("scales", { bidAskMode: value as ChartSettings["scales"]["bidAskMode"], bidAskLineVisible: value === "valueLine" })} copy={copy} />
          <SettingsColorPair label="Bid和Ask颜色" pair={draft.scales.bidAskColors} onChange={(patch) => update("scales", { bidAskColors: { ...draft.scales.bidAskColors, ...patch } })} copy={copy} />
        </fieldset>
        <SettingsCheckbox label="指标和财务名称标签" checked={draft.scales.indicatorNamesVisible} onChange={(value) => update("scales", { indicatorNamesVisible: value })} copy={copy} />
        <SettingsCheckbox label="指标和财务值标签" checked={draft.scales.indicatorValuesVisible} onChange={(value) => update("scales", { indicatorValuesVisible: value })} copy={copy} />
        <SettingsSelect label="坐标模式" value={draft.scales.mode} options={[{ value: "normal", label: "普通" }, { value: "log", label: "对数" }, { value: "percent", label: "百分比" }, { value: "base100", label: "基准 100" }]} onChange={(value) => update("scales", { mode: value as ChartSettings["scales"]["mode"] })} copy={copy} />
        <SettingsCheckbox label="价格坐标标签" checked={draft.scales.priceLabelsVisible} onChange={(value) => update("scales", { priceLabelsVisible: value })} copy={copy} />
        <SettingsCheckbox label="坐标轴边框" checked={draft.scales.axisBorderVisible} onChange={(value) => update("scales", { axisBorderVisible: value })} copy={copy} />
        <SettingsCheckbox label="坐标轴刻度线" checked={draft.scales.axisTicksVisible} onChange={(value) => update("scales", { axisTicksVisible: value })} copy={copy} />
        <SettingsCheckbox label="当前价格线" checked={draft.scales.currentPriceLineVisible} onChange={(value) => update("scales", { currentPriceLineVisible: value })} copy={copy} />
        <SettingsCheckbox disabled={!hasRange} label="高低价线" checked={draft.scales.highLowLineVisible} onChange={(value) => update("scales", { highLowLineVisible: value })} copy={copy} />
        <SettingsCheckbox disabled={!hasBook} label="Bid/Ask线" checked={draft.scales.bidAskLineVisible} onChange={(value) => update("scales", { bidAskLineVisible: value })} copy={copy} />
      </SettingsGroup>
        <Unavailable>
        <SettingsGroup title="时间坐标" copy={copy}>
        <SettingsCheckbox label="标签上显示星期几" checked={draft.scales.showWeekday} onChange={(value) => update("scales", { showWeekday: value })} copy={copy} />
        <SettingsSelect label="日期格式" value={draft.scales.dateFormat} options={[{ value: "weekdayDate", label: "周一 — 1997-09-29" }, { value: "date", label: "1997-09-29" }, { value: "iso", label: "ISO日期时间" }]} onChange={(value) => update("scales", { dateFormat: value as ChartSettings["scales"]["dateFormat"] })} copy={copy} />
        <SettingsSelect label="时间小时格式" value={draft.scales.hoursFormat} options={[{ value: "12", label: "12小时" }, { value: "24", label: "24小时" }]} onChange={(value) => update("scales", { hoursFormat: value as ChartSettings["scales"]["hoursFormat"] })} copy={copy} />
        <SettingsCheckbox label="改变周期时保存图表左边缘位置" checked={draft.scales.saveLeftChartEdge} onChange={(value) => update("scales", { saveLeftChartEdge: value })} copy={copy} />
      </SettingsGroup>
        </Unavailable>
    </>
  );
}

function AppearanceSettingsTab({ draft, update, copy }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="图表基本样式" copy={copy}>
        <div className={styles.inline}>
          <SettingsSelect label="背景" value={draft.appearance.backgroundStyle} options={[{ value: "solid", label: "纯色" }, { value: "gradient", label: "渐变", disabled: true }]} onChange={(value) => update("appearance", { backgroundStyle: value as ChartSettings["appearance"]["backgroundStyle"] })} copy={copy} />
          <SettingsColor label="背景颜色" value={draft.appearance.backgroundColor} onChange={(value) => update("appearance", { backgroundColor: value })} copy={copy} />
        </div>
        <div className={styles.inline}>
          <SettingsGridLineRow label="垂直网格线" visible={draft.appearance.vertGridVisible} value={draft.appearance.vertGridColor} opacity={draft.appearance.vertGridOpacity} onChange={(patch) => update("appearance", {
          ...(patch.visible === undefined ? {} : { vertGridVisible: patch.visible }),
          ...(patch.color === undefined ? {} : { vertGridColor: patch.color }),
          ...(patch.opacity === undefined ? {} : { vertGridOpacity: patch.opacity }),
        })} copy={copy} />
          <SettingsSelect label="垂直网格线样式" value={draft.appearance.vertGridStyle} options={lineStyleOptions} onChange={(value) => update("appearance", { vertGridStyle: value as ChartSettings["appearance"]["vertGridStyle"] })} copy={copy} />
        </div>
        <div className={styles.inline}>
          <SettingsGridLineRow label="水平网格线" visible={draft.appearance.horzGridVisible} value={draft.appearance.horzGridColor} opacity={draft.appearance.horzGridOpacity} onChange={(patch) => update("appearance", {
          ...(patch.visible === undefined ? {} : { horzGridVisible: patch.visible }),
          ...(patch.color === undefined ? {} : { horzGridColor: patch.color }),
          ...(patch.opacity === undefined ? {} : { horzGridOpacity: patch.opacity }),
        })} copy={copy} />
          <SettingsSelect label="水平网格线样式" value={draft.appearance.horzGridStyle} options={lineStyleOptions} onChange={(value) => update("appearance", { horzGridStyle: value as ChartSettings["appearance"]["horzGridStyle"] })} copy={copy} />
        </div>
        <div className={styles.inline}>
          <SettingsCheckbox label="十字线" checked={draft.appearance.crosshairVisible} onChange={(value) => update("appearance", { crosshairVisible: value })} copy={copy} />
          <SettingsColor label="十字线颜色" value={draft.appearance.crosshairColor} onChange={(value) => update("appearance", { crosshairColor: value })} copy={copy} />
          <SettingsSelect label="十字线样式" value={draft.appearance.crosshairStyle} options={lineStyleOptions} onChange={(value) => update("appearance", { crosshairStyle: value as ChartSettings["appearance"]["crosshairStyle"] })} copy={copy} />
        </div>
        <Unavailable>
          <div className={styles.inline}>
          <SettingsSelect label="水印" value={draft.appearance.watermarkMode} options={[{ value: "replay", label: "回放模式" }, { value: "always", label: "始终显示" }, { value: "hidden", label: "隐藏" }]} onChange={(value) => update("appearance", { watermarkMode: value as ChartSettings["appearance"]["watermarkMode"] })} copy={copy} />
          <SettingsColor label="水印颜色" value={draft.appearance.watermarkColor} onChange={(value) => update("appearance", { watermarkColor: value })} copy={copy} />
        </div>
        </Unavailable>
      </SettingsGroup>
      <SettingsGroup title="坐标" copy={copy}>
        <div className={styles.inline}>
          <SettingsColor label="文本" value={draft.appearance.textColor} onChange={(value) => update("appearance", { textColor: value })} copy={copy} />
          <SettingsSelect label="字号" value={String(draft.appearance.textSize)} options={[10, 11, 12, 13, 14, 16, 18, 20].map((value) => ({ value: String(value), label: String(value) }))} onChange={(value) => update("appearance", { textSize: Number(value) })} copy={copy} />
        </div>
        <SettingsColor label="线条" value={draft.appearance.lineColor} onChange={(value) => update("appearance", { lineColor: value })} copy={copy} />
      </SettingsGroup>
        <Unavailable>
        <SettingsGroup title="按钮" copy={copy}>
        <SettingsSelect label="导航" value={draft.appearance.navigationVisibility} options={visibilityOptions} onChange={(value) => update("appearance", { navigationVisibility: value as ChartSettings["appearance"]["navigationVisibility"] })} copy={copy} />
        <SettingsSelect label="窗格" value={draft.appearance.windowVisibility} options={visibilityOptions} onChange={(value) => update("appearance", { windowVisibility: value as ChartSettings["appearance"]["windowVisibility"] })} copy={copy} />
      </SettingsGroup>
        </Unavailable>
      <SettingsGroup title="利润率" copy={copy}>
        <SettingsNumber label="顶部" value={draft.appearance.marginTop} onChange={(value) => update("appearance", { marginTop: value })} min={0} max={50} suffix="%" copy={copy} />
        <SettingsNumber label="底部" value={draft.appearance.marginBottom} onChange={(value) => update("appearance", { marginBottom: value })} min={0} max={50} suffix="%" copy={copy} />
        <SettingsNumber label="右侧" value={draft.appearance.marginRight} onChange={(value) => update("appearance", { marginRight: value })} min={0} max={50} suffix="根K线" copy={copy} />
      </SettingsGroup>
    </>
  );
}

function TradingSettingsTab({ draft, update, copy }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="普通" copy={copy}>
        <SettingsCheckbox hint="图表上直接显示买入和卖出按钮" disabled label="买/卖按钮" checked={false} onChange={(value) => update("trading", { buySellButtonsVisible: value })} copy={copy} />
        <SettingsCheckbox label="一键交易" checked={draft.trading.instantTrading} onChange={(value) => update("trading", { instantTrading: value })} hint="无需确认即可下单、编辑、取消或平仓" copy={copy} />
        <div className={styles.inline}>
          <SettingsCheckbox label="执行声音" checked={draft.trading.executionSound} onChange={(value) => update("trading", { executionSound: value })} copy={copy} />
          <SettingsSlider label="音量" value={Math.round(draft.trading.executionSoundVolume * 100)} onChange={(value) => update("trading", { executionSoundVolume: value / 100 })} min={0} max={100} copy={copy} />
        </div>
        <SettingsSelect label="声音" value={draft.trading.sound} options={[{ value: "bell", label: "闹铃" }, { value: "pop", label: "提示音" }, { value: "none", label: "无" }]} onChange={(value) => update("trading", { sound: value as ChartSettings["trading"]["sound"] })} copy={copy} />
        <SettingsCheckbox label="仅显示拒绝通知" checked={draft.trading.onlyRejectedNotifications} onChange={(value) => update("trading", { onlyRejectedNotifications: value })} copy={copy} />
      </SettingsGroup>
      <SettingsGroup title="外观" copy={copy}>
        <SettingsCheckbox label="仓位和订单" checked={draft.trading.positionsOrdersVisible} onChange={(value) => update("trading", { positionsOrdersVisible: value })} copy={copy} />
        <SettingsCheckbox label="反向仓位按钮" checked={draft.trading.reversePositionButtonVisible} onChange={(value) => update("trading", { reversePositionButtonVisible: value })} copy={copy} />
        <SettingsCheckbox label="市价单的项目订单" checked={draft.trading.marketOrderPreviewVisible} onChange={(value) => update("trading", { marketOrderPreviewVisible: value })} copy={copy} />
        <SettingsCheckbox label="盈利和亏损值" checked={draft.trading.profitLossVisible} onChange={(value) => update("trading", { profitLossVisible: value })} copy={copy} />
        <SettingsSelect label="盈利和亏损单位" value={draft.trading.profitLossUnit} options={unitOptions} onChange={(value) => update("trading", { profitLossUnit: value as ChartSettings["trading"]["profitLossUnit"] })} copy={copy} />
        <SettingsCheckbox label="持仓" checked={draft.trading.holdingsVisible} onChange={(value) => update("trading", { holdingsVisible: value })} copy={copy} />
        <SettingsCheckbox label="包围单" checked={draft.trading.bracketsVisible} onChange={(value) => update("trading", { bracketsVisible: value })} copy={copy} />
        <SettingsSelect label="包围单单位" value={draft.trading.bracketsUnit} options={unitOptions} onChange={(value) => update("trading", { bracketsUnit: value as ChartSettings["trading"]["bracketsUnit"] })} copy={copy} />
        <SettingsCheckbox label="订单" checked={draft.trading.ordersVisible} onChange={(value) => update("trading", { ordersVisible: value })} copy={copy} />
        <SettingsCheckbox label="仓位" checked={draft.trading.positionsVisible} onChange={(value) => update("trading", { positionsVisible: value })} copy={copy} />
        <SettingsSelect label="订单和仓位对齐" value={draft.trading.ordersPositionAlignment} options={alignmentOptions} onChange={(value) => update("trading", { ordersPositionAlignment: value as ChartSettings["trading"]["ordersPositionAlignment"] })} copy={copy} />
        <SettingsCheckbox label="延伸价格线" checked={draft.trading.extendedPriceLineVisible} onChange={(value) => update("trading", { extendedPriceLineVisible: value })} copy={copy} />
        <SettingsCheckbox label="执行标记" checked={draft.trading.executionMarkersVisible} onChange={(value) => update("trading", { executionMarkersVisible: value })} copy={copy} />
        <SettingsCheckbox label="执行标签" checked={draft.trading.executionLabelsVisible} onChange={(value) => update("trading", { executionLabelsVisible: value })} copy={copy} />
        <SettingsCheckbox label="图表快照中的订单、执行和仓位" checked={draft.trading.chartSnapshotTradingVisible} onChange={(value) => update("trading", {
          chartSnapshotTradingVisible: value,
          ordersOnScreenshotsVisible: value,
          executionsOnScreenshotsVisible: value,
          positionsOnScreenshotsVisible: value,
        })} copy={copy} />
      </SettingsGroup>
    </>
  );
}

function AlertsSettingsTab({ draft, update, copy }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="图表线可见性" copy={copy}>
        <div className={styles.inline}>
          <SettingsCheckbox label="显示警报线" checked={draft.alerts.alertLineVisible} onChange={(value) => update("alerts", { alertLineVisible: value })} copy={copy} />
          <SettingsColor label="警报线颜色" value={draft.alerts.alertLineColor} onChange={(value) => update("alerts", { alertLineColor: value })} copy={copy} />
        </div>
        <SettingsCheckbox label="仅活动警报" checked={draft.alerts.onlyActiveAlerts} onChange={(value) => update("alerts", { onlyActiveAlerts: value })} copy={copy} />
      </SettingsGroup>
      <SettingsGroup title="通知" copy={copy}>
        <div className={styles.inline}>
          <SettingsCheckbox label="警报音量" checked={draft.alerts.alertVolumeEnabled} onChange={(value) => update("alerts", { alertVolumeEnabled: value })} copy={copy} />
          <SettingsSlider label="音量" value={Math.round(draft.alerts.alertVolume * 100)} onChange={(value) => update("alerts", { alertVolume: value / 100 })} min={0} max={100} copy={copy} />
        </div>
        <SettingsCheckbox label="自动隐藏弹窗" checked={draft.alerts.autoHideToasts} onChange={(value) => update("alerts", { autoHideToasts: value })} copy={copy} />
      </SettingsGroup>
    </>
  );
}

function EventsSettingsTab({ kind, draft, update, copy }: TabContentProps) {
  return (
    <>
      <SettingsGroup title="事件" copy={copy}>
        <div className={styles.inline}>
          <SettingsCheckbox label="观点" checked={draft.events.ideasVisible} onChange={(value) => update("events", { ideasVisible: value })} copy={copy} />
          <SettingsSelect label="观点筛选" value={draft.events.ideasFilter} options={[{ value: "all", label: "所有观点" }]} onChange={(value) => update("events", { ideasFilter: value as ChartSettings["events"]["ideasFilter"] })} copy={copy} />
        </div>
        {kind === "stock" && <>
        <SettingsCheckbox label="股利" checked={draft.events.dividendsVisible} onChange={(value) => update("events", { dividendsVisible: value })} copy={copy} />
        <SettingsCheckbox label="拆分" checked={draft.events.splitsVisible} onChange={(value) => update("events", { splitsVisible: value })} copy={copy} />
        <SettingsCheckbox label="收益" checked={draft.events.earningsVisible} onChange={(value) => update("events", { earningsVisible: value })} copy={copy} />
        <SettingsCheckbox label="收益间隔" checked={draft.events.earningsBreakVisible} onChange={(value) => update("events", { earningsBreakVisible: value })} copy={copy} />
        </>}
        {kind !== "stock" && <>
        <SettingsCheckbox label="经济事件" checked={draft.events.economicEventsVisible} onChange={(value) => update("events", { economicEventsVisible: value })} copy={copy} />
        <SettingsCheckbox label="只显示未来事件" checked={draft.events.futureEventsOnly} onChange={(value) => update("events", { futureEventsOnly: value })} copy={copy} />
        </>}
        <div className={styles.inline}>
          <SettingsCheckbox label={kind === "stock" ? "交易日间隔" : "事件线"} checked={draft.events.eventLineVisible} onChange={(value) => update("events", { eventLineVisible: value })} copy={copy} />
          <SettingsColor label="事件线颜色" value={draft.events.eventLineColor} onChange={(value) => update("events", { eventLineColor: value })} copy={copy} />
        </div>
        <SettingsCheckbox label="最新消息" checked={draft.events.newsVisible} onChange={(value) => update("events", { newsVisible: value })} copy={copy} />
        <SettingsCheckbox label="新闻通知" checked={draft.events.newsNotificationsVisible} onChange={(value) => update("events", { newsNotificationsVisible: value })} copy={copy} />
      </SettingsGroup>
    </>
  );
}

export function ChartSettingsTabContent({ activeTab, ...props }: TabContentProps & { activeTab: ChartSettingsTab }) {
  switch (activeTab) {
    case "symbol": return <SymbolSettingsTab {...props} />;
    case "status": return <StatusSettingsTab {...props} />;
    case "scales": return <ScalesSettingsTab {...props} />;
    case "appearance": return <AppearanceSettingsTab {...props} />;
    case "trading": return <Unavailable><TradingSettingsTab {...props} /></Unavailable>;
    case "alerts": return <Unavailable><AlertsSettingsTab {...props} /></Unavailable>;
    case "events": return <Unavailable><EventsSettingsTab {...props} /></Unavailable>;
  }
}
