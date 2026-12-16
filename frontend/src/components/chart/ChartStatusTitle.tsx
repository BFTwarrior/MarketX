"use client";
import { EyeOff } from "lucide-react";
import type { MouseEventHandler, ReactNode } from "react";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { SymbolLogo } from "@/components/watchlist/SymbolLogo";
import { translate, type AppLanguage } from "@/i18n/localization";
import type { ChartSettings } from "@/store/chartSettingsModel";
import type { StatusLineContext } from "./ChartPaneHud";
import { cleanExchangeName } from "./exchangeDisplay";
import { hudInterval, hudTitle } from "./chartStatus";
import styles from "./ChartStatusTitle.module.css";

type TitleProps = StatusLineContext & {
  symbol: string;
  providerSymbol?: string;
  provider?: string;
  description?: string;
  exchange: string;
  timeframe: string;
  status: ChartSettings["status"];
  language: AppLanguage;
};

function Control({ tip, action, children, expanded }: {
  tip: string;
  action?: MouseEventHandler<HTMLButtonElement>;
  children: ReactNode;
  expanded?: boolean;
}) {
  const { tooltipNode, triggerProps } = useHoverTooltip({ text: tip, placement: "top", suppressed: expanded });
  return <>
    <button type="button" aria-label={tip} aria-expanded={expanded} aria-disabled={!action}
      {...triggerProps} onClick={action} className={styles.control}>
      {children}
    </button>
    {tooltipNode}
  </>;
}

function openToolbar(control: "symbol" | "interval-menu") {
  const trigger = control === "symbol"
    ? document.querySelector<HTMLButtonElement>('[data-toolbar-control="symbol"]')
    : document.querySelector('[data-toolbar-control="timeframes"] .top-toolbar-caret-hover')?.closest("button");
  trigger?.click();
}

function Session({ session, provider, replay, language }: TitleProps) {
  const zh = language.startsWith("zh");
  const continuous = !session && provider === "binance";
  const open = !replay && (session === "open" || continuous);
  const closed = !replay && session === "closed";
  const label = replay ? translate(language, "panel.replay")
    : continuous ? (zh ? "全天交易" : "24-hour session")
    : open ? translate(language, "watchlist.details.open")
    : closed ? translate(language, "watchlist.details.closed")
    : zh ? "交易时段未知" : "Session unknown";
  const flag = zh ? "标记品种" : "Flag symbol";
  const { tooltipNode, triggerProps } = useHoverTooltip({ text: label, placement: "top" });
  return (
    <span className={styles.session} {...triggerProps} aria-label={label} role="img">
      <span className={styles.badge} data-state={open ? "open" : replay ? "replay" : "inactive"}>
        {closed || replay ? label : null}
      </span>
      <span className={styles.flag} aria-disabled="true" aria-label={flag} role="img" />
      {tooltipNode}
    </span>
  );
}

export function ChartStatusTitle(props: TitleProps) {
  const { restoreSeries, language, symbol, providerSymbol, description, exchange, provider, timeframe, status, menuOpen, openMenu } = props;
  const zh = language.startsWith("zh");
  const venue = exchange || provider ? cleanExchangeName(exchange, provider) : "";
  const name = hudTitle(symbol, providerSymbol, description, status.titleMode);
  const venueTip = venue === "Binance" && zh ? "币安" : exchange || venue;
  return (
    <div data-chart-ui className={styles.title} style={restoreSeries ? { color: "#b8b8b8", maxWidth: "100%" } : undefined} data-menu={menuOpen || undefined}>
      {(status.titleVisible || status.logoVisible) && <Control tip={zh ? "变更品种" : "Change symbol"} action={() => openToolbar("symbol")}>
        {status.logoVisible && <SymbolLogo key={symbol} id={symbol} size={18} />}
        {status.titleVisible && <span className={styles.name}>{name}</span>}
      </Control>}
      {status.titleVisible && <>
        <span>·</span>
        <Control tip={zh ? "变更周期" : "Change interval"} action={() => openToolbar("interval-menu")}>
          {hudInterval(timeframe, language)}
        </Control>
        {venue && <><span>·</span><Control tip={venueTip}>{venue}</Control></>}
        {restoreSeries
          ? <span className={styles.flag} aria-hidden="true" style={{ display: "block", position: "static", marginInline: 6 }} />
          : <Session {...props} />}
      </>}
      {restoreSeries && <Control tip={translate(language, "chartParity.show")} action={restoreSeries}>
        <EyeOff size={18} strokeWidth={1.4} className="text-ink" />
      </Control>}
      <span className={styles.more}>
        <Control tip={translate(language, "watchlist.action.more")} expanded={!!menuOpen}
          action={openMenu && ((event) => openMenu(event.currentTarget.getBoundingClientRect()))}>
          <svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true" fill="none" stroke="currentColor">
            {[6, 12, 18].map(x => <circle key={x} cx={x} cy="10" r="1.2" />)}
          </svg>
        </Control>
      </span>
    </div>
  );
}
