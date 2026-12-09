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

  // Binance: Official yellow diamond icon
  if (p === "binance" || ex.includes("binance")) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full overflow-hidden shadow-xs ${className}`}
        style={{ width: size, height: size }}
        title="Binance"
      >
        <svg
          viewBox="0 0 32 32"
          width={size}
          height={size}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="16" cy="16" r="16" fill="#F0B90B" />
          <path
            d="M16 7.5L19.5 11L16 14.5L12.5 11L16 7.5ZM10 13.5L13.5 17L10 20.5L6.5 17L10 13.5ZM22 13.5L25.5 17L22 20.5L18.5 17L22 13.5ZM16 19.5L19.5 23L16 26.5L12.5 23L16 19.5ZM14.3 14.3L16 12.6L17.7 14.3L16 16L14.3 14.3Z"
            fill="#181A20"
          />
        </svg>
      </span>
    );
  }

  if (p === "bybit" || ex.includes("bybit")) {
    return (
      <img
        src="/exchanges/bybit.svg"
        width={size}
        height={size}
        alt=""
        title="Bybit"
        className={["shrink-0", className].filter(Boolean).join(" ")}
      />
    );
  }

  if (p === "okx" || ex.includes("okx")) {
    return (
      <span
        className={["inline-flex shrink-0 items-center justify-center rounded-full bg-white", className].filter(Boolean).join(" ")}
        style={{ width: size, height: size }}
        title="OKX"
      >
        <img
          src="/exchanges/okx.svg"
          width={Math.round(size * 0.76)}
          height={Math.round(size * 0.76)}
          alt=""
          title="OKX"
        />
      </span>
    );
  }

  if (p === "bitget" || ex.includes("bitget")) {
    return (
      <img
        src="/exchanges/bitget.svg"
        width={size}
        height={size}
        alt=""
        title="Bitget"
        className={["shrink-0", className].filter(Boolean).join(" ")}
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
