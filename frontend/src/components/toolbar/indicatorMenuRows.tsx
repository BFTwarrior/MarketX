"use client";

import { SMC_MENU_ITEMS } from "@/components/chart/smcMenuItems";
import { useI18n } from "@/hooks/useI18n";
import {
  indicatorDisplayDescription,
  indicatorDisplayName,
} from "@/i18n/localization";
import { type IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { type PublicIndicatorScript } from "@/services/api/resources/pineScriptsApi";
import { formatPublicBoosts } from "@/services/indicatorStoreModel";
import { type SmcSettings } from "@/store/smcStore";
import { type CustomIndicatorScript } from "@/types/indicators";
import { cn } from "@/utils/cn";
import type { ReactNode } from "react";
import {
  Activity,
  AlignJustify,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Braces,
  ChartArea,
  ChartNoAxesCombined,
  ChartSpline,
  Check,
  CircleDot,
  Gauge,
  Layers,
  LineChart,
  Minus,
  Move3d,
  Percent,
  Plus,
  Radio,
  Scale,
  ShoppingBag,
  Sigma,
  Star,
  Trash2,
  TrendingUp,
  Waves,
  type LucideIcon,
} from "lucide-react";

/**
 * Presentational rows for the indicator browser, styled after TradingView's
 * "Indicators, metrics & strategies" dialog:
 *
 * - 32px rows with an 8px radius and a `#f2f2f2`-style hover fill
 * - a 20px glyph slot, a single-line 14px name, and hover-revealed actions
 * - one header row above the scroll area instead of per-row controls
 *
 * Extracted from `IndicatorMenu.tsx` so that file holds the dialog's data flow
 * (catalog loading, search, favourites, add/remove) and this one holds the
 * markup for a single row. These components are pure functions of their props —
 * no store access, no effects.
 */

const ROW_CLASS =
  "group flex h-8 w-full items-center gap-2 rounded-lg pl-2 pr-3 text-left text-sm text-ink transition-colors hover:bg-terminal-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand";

const GLYPH_CLASS =
  "flex h-5 w-5 shrink-0 items-center justify-center text-ink-faint";

const HOVER_ACTION_CLASS =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted opacity-0 transition-[opacity,color,background-color] hover:bg-terminal-pressed hover:text-brand focus-visible:opacity-100 group-hover:opacity-100";

/**
 * Glyph per built-in indicator type.
 *
 * The catalogue itself is delivered by the backend (`listIndicatorRuntimeCatalog`),
 * and each indicator folder may now name its own glyph in `manifest.json`. That
 * declared name wins in `indicatorIcon`; this map stays as the fallback for the
 * indicators that ship without one, and as the reviewer-facing list of which
 * glyph each built-in currently uses.
 *
 * Every type currently shipped under `backend/internal/pineruntime/sources/<TYPE>/`
 * is listed below; unknown types fall back to `ChartNoAxesCombined`.
 *
 * The groupings follow the semantics of each indicator, not the pane it draws in.
 * Those are two different axes: `overlay` in the `.pine` source only says whether
 * it renders over price, so ADR (volatility, main pane) and ATR (volatility,
 * sub-pane) end up with the same glyph while DMI (trend, sub-pane) pairs with the
 * oscillators. Do not "fix" that by reading `overlay` as a category — it is not.
 */
const ICON_BY_TYPE: Record<string, LucideIcon> = {
  // Moving averages.
  SMA: TrendingUp,
  EMA: TrendingUp,
  WMA: ChartSpline,
  VWAP: LineChart,
  // Channels.
  BOLL: Waves,
  DONCHIAN: AlignJustify,
  KELTNER: Move3d,
  // Trend detection and structure.
  SUPERTREND: TrendingUp,
  PSAR: CircleDot,
  ICHIMOKU: ChartArea,
  FVG: Layers,
  // Volatility. ADR is drawn over price, ATR in its own pane — same semantics.
  ADR: Gauge,
  ATR: Gauge,
  // Oscillators.
  RSI: Activity,
  MACD: Activity,
  KDJ: Radio,
  STOCH: Radio,
  CCI: Sigma,
  WILLIAMSR: Minus,
  DMI: ArrowUpDown,
  // Momentum.
  ROC: Percent,
  MOMENTUM: ArrowUpRight,
  // Volume.
  OBV: BarChart3,
  MFI: Scale,
  VSA: BarChart3,
};

/**
 * Glyphs an indicator folder may name in its manifest `icon` field.
 *
 * A shared folder cannot import from this bundle, so it names a glyph and the
 * frontend resolves it here. Keeping the allow-list explicit means an unknown
 * name degrades to the type fallback instead of silently rendering nothing.
 */
const GLYPH_BY_NAME: Record<string, LucideIcon> = {
  activity: Activity,
  "align-justify": AlignJustify,
  "arrow-up-down": ArrowUpDown,
  "arrow-up-right": ArrowUpRight,
  "bar-chart": BarChart3,
  braces: Braces,
  "chart-area": ChartArea,
  "chart-no-axes-combined": ChartNoAxesCombined,
  "chart-spline": ChartSpline,
  "circle-dot": CircleDot,
  gauge: Gauge,
  layers: Layers,
  "line-chart": LineChart,
  minus: Minus,
  "move-3d": Move3d,
  percent: Percent,
  radio: Radio,
  scale: Scale,
  "shopping-bag": ShoppingBag,
  sigma: Sigma,
  "trending-up": TrendingUp,
  waves: Waves,
};

/**
 * Resolve a glyph for an indicator.
 *
 * An indicator folder may name its own glyph in `manifest.json`, and that
 * declaration wins, so a newly dropped-in indicator can pick a glyph without
 * touching this file. Otherwise the type-keyed map above decides, and unknown
 * types land on the neutral fallback.
 */
function indicatorIcon(item: { type: string; icon?: string }): LucideIcon {
  const declared = item.icon?.trim();
  if (declared) {
    const named = GLYPH_BY_NAME[declared];
    if (named) return named;
  }
  return ICON_BY_TYPE[item.type.toUpperCase()] ?? ChartNoAxesCombined;
}

/** Column header shared by every indicator list, matching TradingView's 11px caption. */
export function IndicatorListHeader({
  author = false,
  boosts = false,
}: {
  author?: boolean;
  boosts?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 pl-2 pr-3 text-xs font-normal tracking-[0.4px] text-ink-faint">
      <span className="min-w-0 flex-1 pl-[26px]">
        {t("indicatorMenu.scriptNameHeader")}
      </span>
      {author && (
        <span className="hidden w-[110px] shrink-0 truncate sm:block">
          {t("indicatorMenu.authorHeader")}
        </span>
      )}
      {boosts && (
        <span className="w-[52px] shrink-0 text-right">
          {t("indicatorMenu.boostsHeader")}
        </span>
      )}
      <span className="w-6 shrink-0" aria-hidden="true" />
    </div>
  );
}

export function SmcIndicatorList({
  settings,
  onToggle,
  query = "",
}: {
  settings: SmcSettings;
  onToggle: (key: keyof SmcSettings) => void;
  query?: string;
}) {
  const normalized = query.trim().toLowerCase();
  const rows = SMC_MENU_ITEMS.filter(
    (item) => !normalized || item.label.toLowerCase().includes(normalized),
  );
  return (
    <div role="group" aria-label="Smart Money Concepts">
      {rows.map((item) => (
        <button
          key={item.key}
          type="button"
          role="checkbox"
          aria-checked={settings[item.key]}
          onClick={() => onToggle(item.key)}
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-ink transition-colors hover:bg-terminal-hover"
        >
          <span
            className={cn(
              "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border",
              settings[item.key]
                ? "border-transparent"
                : "border-terminal-border-strong",
            )}
            style={{
              background: settings[item.key] ? item.color : "transparent",
            }}
          >
            {settings[item.key] && <Check size={10} className="text-white" />}
          </span>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
        </button>
      ))}
      {rows.length === 0 && (
        <EmptyState>No SMC indicators match this search.</EmptyState>
      )}
    </div>
  );
}

/**
 * Official catalog row (Technical Indicators). The whole row adds the indicator, exactly like
 * TradingView; a `+` affordance fades in on hover/keyboard focus so the action
 * is discoverable without a permanent "Add" column.
 */
export function CatalogIndicatorRow({
  item,
  favorite = false,
  onToggleFavorite,
  onAdd,
}: {
  item: IndicatorRuntimeDefinition;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  onAdd: () => void;
}) {
  const { t, language } = useI18n();
  const name = indicatorDisplayName(language, item.type, item.name);
  const description = indicatorDisplayDescription(
    language,
    item.type,
    item.description,
  );
  const Icon = indicatorIcon(item);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onAdd}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onAdd();
      }}
      title={description || name}
      aria-label={`${t("indicatorMenu.addToChart")}: ${name}`}
      data-indicator-row={item.type}
      className={ROW_CLASS}
    >
      {onToggleFavorite ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
          aria-label={favorite ? t("indicatorMenu.removeFromFavorites") : t("indicatorMenu.addToFavorites")}
          title={favorite ? t("indicatorMenu.removeFromFavorites") : t("indicatorMenu.addToFavorites")}
          className={cn(
            "flex h-5 w-5 shrink-0 items-center justify-center rounded-sm transition-colors hover:text-choch",
            favorite
              ? "text-choch"
              : "text-ink-faint opacity-0 group-hover:opacity-100",
          )}
        >
          <Star size={14} fill={favorite ? "currentColor" : "none"} />
        </button>
      ) : (
        <span className={GLYPH_CLASS}>
          <Icon size={16} strokeWidth={1.8} />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={(event) => {
          event.stopPropagation();
          onAdd();
        }}
        className={HOVER_ACTION_CLASS}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

/** Personal Pine script row: favorite on the left, add/source/delete on hover. */
export function ScriptRow({
  script,
  onAdd,
  onFavorite,
  onSource,
  onDelete,
}: {
  script: CustomIndicatorScript;
  onAdd: () => void;
  onFavorite: () => void;
  onSource: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onAdd}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onAdd();
      }}
      title={script.name}
      aria-label={`${t("indicatorMenu.addToChart")}: ${script.name}`}
      data-indicator-row={script.id}
      className={ROW_CLASS}
    >
      <button
        type="button"
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
          onFavorite();
        }}
        aria-label={t("indicatorMenu.addToFavorites")}
        title={t("indicatorMenu.addToFavorites")}
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-sm transition-colors hover:text-choch",
          script.favorite
            ? "text-choch"
            : "text-ink-faint opacity-0 group-hover:opacity-100",
        )}
      >
        <Star size={14} fill={script.favorite ? "currentColor" : "none"} />
      </button>
      <span className="min-w-0 flex-1 truncate">{script.name}</span>
      <button
        type="button"
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
          onSource();
        }}
        aria-label={t("indicatorMenu.openSource")}
        title={t("indicatorMenu.openSource")}
        className={HOVER_ACTION_CLASS}
      >
        <Braces size={14} />
      </button>
      <button
        type="button"
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
        aria-label={t("indicatorMenu.deleteScript")}
        title={t("indicatorMenu.deleteScript")}
        className={cn(HOVER_ACTION_CLASS, "hover:text-bear")}
      >
        <Trash2 size={14} />
      </button>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-ink-muted opacity-0 transition-opacity group-hover:opacity-100">
        <Plus size={15} />
      </span>
    </div>
  );
}

/** Featured (publicly shared) script row: name + author + boosts, add on hover. */
export function StoreRow({
  item,
  showFavoriteMarker,
  onAdd,
}: {
  item: PublicIndicatorScript;
  showFavoriteMarker: boolean;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onAdd}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onAdd();
      }}
      title={`${item.name} · ${item.author}`}
      aria-label={`${t("indicatorMenu.addToChart")}: ${item.name}`}
      data-indicator-row={item.id}
      className={ROW_CLASS}
    >
      {showFavoriteMarker ? (
        <Star size={16} className={GLYPH_CLASS} fill="none" />
      ) : (
        <span className={GLYPH_CLASS}>
          <ChartNoAxesCombined size={16} strokeWidth={1.8} />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      <span className="hidden w-[110px] shrink-0 truncate text-ink-muted sm:block">
        {item.author}
      </span>
      <span className="w-[52px] shrink-0 text-right text-ink-muted">
        {formatPublicBoosts(item.boosts)}
      </span>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={(event) => {
          event.stopPropagation();
          onAdd();
        }}
        className={HOVER_ACTION_CLASS}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="mx-1 mt-1 rounded-lg border border-dashed border-terminal-border px-4 py-8 text-center text-xs leading-5 text-ink-muted">
      {children}
    </div>
  );
}

/** Renders a sidebar category button in the desktop indicator browser. */
export function SidebarButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm transition-colors",
        active
          ? "bg-terminal-hover font-semibold text-ink"
          : "text-ink hover:bg-terminal-hover",
      )}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-ink-muted">
        {icon}
      </span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

/** Renders a labelled sidebar group inside the desktop indicator browser. */
export function SidebarGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 px-2 text-xs font-normal leading-[18px] tracking-[0.4px] text-ink-muted">
        {label}
      </div>
      {children}
    </div>
  );
}

/** Renders a pill tab button in the desktop indicator section strip. */
export function SectionTab({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "flex h-7 shrink-0 items-center justify-center rounded-full px-3 text-sm transition-colors",
        active
          ? "bg-ink text-terminal-panel dark:bg-terminal-pressed dark:text-ink"
          : "bg-terminal-panel-3 text-ink hover:bg-terminal-hover",
      )}
    >
      {label}
    </button>
  );
}

/** Mini Pine Script icon for launching the Pine Editor from the indicator browser. */
export function TvPineMiniIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none" className="shrink-0" aria-hidden="true">
      <path
        fill="currentColor"
        d="M22.38 10.18a.5.5 0 0 0-.78.02l-9.5 12.5a.5.5 0 0 0 .57.77l6.85-2.4 5.72 4.81c.17.14.4.16.59.04l5.93-3.75a.5.5 0 0 0 .12-.74zm-8.47 11.8L22 11.3l8.73 10.33-5.14 3.25-5.65-4.76a.5.5 0 0 0-.5-.1z"
      />
      <path
        fill="currentColor"
        d="M13.64 26 9.1 32.2a.5.5 0 0 0 .4.8h25a.5.5 0 0 0 .4-.8L30.36 26l-.8.59 3.95 5.4H10.5l3.96-5.4z"
      />
    </svg>
  );
}
