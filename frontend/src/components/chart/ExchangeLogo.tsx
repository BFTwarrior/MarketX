"use client";
import type { MarketProvider } from "@/types";

export interface ExchangeLogoProps {
  provider?: MarketProvider | string;
  exchange?: string;
  size?: number;
  className?: string;
}

/**
 * Renders a compact provider mark. Only verified exchange marks should be described as official.
 */
export function ExchangeLogo({
  provider,
  exchange,
  size = 16,
  className = "",
}: ExchangeLogoProps) {
  const p = (provider || "").toLowerCase();
  const ex = (exchange || "").toLowerCase();

  // Keep the same local exchange asset in chart and watchlist rows.
  const officialMark = [
    { key: "binance", file: "binance.svg", title: "Binance", match: p === "binance" || ex.includes("binance") },
    { key: "bybit", file: "bybit.svg", title: "Bybit", match: p === "bybit" || ex.includes("bybit") },
    { key: "okx", file: "okx.svg", title: "OKX", match: p === "okx" || ex.includes("okx") },
    { key: "bitget", file: "bitget.svg", title: "Bitget", match: p === "bitget" || ex.includes("bitget") },
    { key: "gate", file: "gate.svg", title: "Gate", match: p === "gate" || ex.includes("gate") },
    { key: "kucoin", file: "kucoin.svg", title: "KuCoin", match: p === "kucoin" || ex.includes("kucoin") },
  ].find((entry) => entry.match);
  if (officialMark) {
    return (
      <img
        key={officialMark.key}
        src={`/exchanges/${officialMark.file}`}
        width={size}
        height={size}
        alt=""
        title={officialMark.title}
        className={["shrink-0 rounded-full", className].filter(Boolean).join(" ")}
        style={{ width: size, height: size }}
      />
    );
  }

  // Generic MT5 provider badge; this is not the official MetaTrader logo.
  if (p === "mt5" || ex.includes("mt5")) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full overflow-hidden shadow-xs ${className}`}
        style={{ width: size, height: size }}
        title="MetaTrader 5"
      >
        <svg
          viewBox="0 0 32 32"
          width={size}
          height={size}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="16" cy="16" r="16" fill="#1877F2" />
          <path
            d="M9 19.5H12.5V23.5H9V19.5ZM14.25 13.5H17.75V23.5H14.25V13.5ZM19.5 8.5H23V23.5H19.5V8.5Z"
            fill="#FFFFFF"
          />
        </svg>
      </span>
    );
  }

  // OANDA: Red branded emblem
  if (p === "oanda" || ex.includes("oanda")) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#E53E3E] font-bold text-white text-[9px] leading-none ${className}`}
        style={{ width: size, height: size }}
        title="OANDA"
      >
        O
      </span>
    );
  }

  // Default fallback circle
  const initial = (exchange || provider || "E").charAt(0).toUpperCase();
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-terminal-panel-3 font-semibold text-ink-muted text-[9px] leading-none border border-terminal-border ${className}`}
      style={{ width: size, height: size }}
      title={exchange || "Exchange"}
    >
      {initial}
    </span>
  );
}
