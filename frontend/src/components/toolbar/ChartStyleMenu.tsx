"use client";

import { Fragment } from "react";
import type { Translate } from "@/i18n/localization";
import { useAtomValue } from "jotai";
import { Dropdown } from "@/components/ui/Dropdown";
import { useChartStyleFavorites } from "@/hooks/useChartStyleFavorites";
import { useI18n } from "@/hooks/useI18n";
import { chartSettingsAtom, type ChartChartStyle } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { cn } from "@/utils/cn";
import {
  CHART_STYLE_LABEL_KEYS,
  chartStyleAvailability,
  chartStyleMenuGroups,
  hasToolbarChartStyleMenuChevron,
} from "./chartStyleCatalog";
import { ChartStyleGlyph, ChartStyleStar } from "./ChartStyleGlyph";
import { ToolbarButton } from "./ToolbarButton";
import { useChartStyleHistory } from "./useChartStyleHistory";

// Current TradingView A/B measurement (2026-11-17): the complete style menu is
// 264px wide. Rows are 40px tall with a 6px container inset; the 13px divider
// carries a 1px line between the six style groups.
const MENU_WIDTH = 264;

export function ChartStyleMenu() {
  const { t } = useI18n();
  const settings = useAtomValue(chartSettingsAtom);
  const changeStyle = useChartStyleHistory();
  const theme = useAtomValue(themeAtom);
  const style = settings.symbol.style;
  const dark = theme === "dark";
  // Star behaviour and persistence are shared with the interval menu through
  // the same hook shape: mark-only, no reordering, local cache + cloud sync.
  const { favorites, toggleFavorite } = useChartStyleFavorites();
  const hasStyleSiblings = hasToolbarChartStyleMenuChevron(favorites, style);
  // Measured TV 3.5 behaviour (2026-11-16 A/B): the style menu is a flat
  // catalogue and a star only flips in place — no hoisted "favorites" group, no
  // reordering, row count unchanged. The favourites list drives the toolbar
  // quick-style row instead, not this menu's layout.
  const groups = chartStyleMenuGroups();

  return (
    <Dropdown
      width={MENU_WIDTH}
      panelClassName="tv-toolbar-menu backdrop-blur-none"
      panelStyle={{
        // The shared Dropdown surface owns TV's measured geometry and fill.
        borderRadius: 6,
      }}
      trigger={(open) => (
        <ToolbarButton
          size={hasStyleSiblings ? "plain" : "icon"}
          active={open}
          data-toolbar-control="chart-style"
          className={cn(hasStyleSiblings && "w-[24px]", "text-toolbar-ink")}
          // TV's trigger announces the current style name, not a fixed label.
          aria-label={t(CHART_STYLE_LABEL_KEYS[style])}
          aria-haspopup="menu"
          aria-expanded={open}
          title={t(CHART_STYLE_LABEL_KEYS[style])}
        >
          {hasStyleSiblings ? (
            <span className="top-toolbar-caret-hover">
              <svg
                data-chart-style-caret=""
                aria-hidden="true"
                width="8"
                height="4"
                viewBox="0 0 16 8"
                fill="currentColor"
                className="shrink-0 top-toolbar-caret-icon"
              >
                <path d="M0 1.475l7.396 6.04.596.485.593-.49L16 1.39 14.807 0 7.393 6.122 8.58 6.12 1.186.08z" />
              </svg>
            </span>
          ) : (
            <ChartStyleGlyph style={style} size={28} />
          )}
        </ToolbarButton>
      )}
    >
      {(close) => (
        <div
          role="menu"
          aria-label={t("chartStyle.button")}
          data-chart-style-menu
          className={cn(
            "px-[6px] text-[14px] leading-[18px]",
            // TV light theme label colour measured rgb(0,0,0); the dark token is
            // kept until the TV dark-theme pass measures its own values.
            dark ? "text-ink" : "text-black",
          )}
        >
          <ChartStyleMenuRows
            groups={groups}
            style={style}
            dark={dark}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            changeStyle={changeStyle}
            t={t}
            close={close}
          />
        </div>
      )}
    </Dropdown>
  );
}

type ChartStyleGroups = ReturnType<typeof chartStyleMenuGroups>;

function ChartStyleMenuRows({
  groups,
  style,
  dark,
  favorites,
  toggleFavorite,
  changeStyle,
  t,
  close,
}: {
  groups: ChartStyleGroups;
  style: ChartChartStyle;
  dark: boolean;
  favorites: readonly ChartChartStyle[];
  toggleFavorite: (style: ChartChartStyle) => void;
  changeStyle: ReturnType<typeof useChartStyleHistory>;
  t: Translate;
  close: () => void;
}) {
  return (
    <>
      {groups.map((group, groupIndex) => (
        <Fragment key={groupIndex}>
          {groupIndex > 0 && (
            <div className="flex h-[13px] items-center" data-chart-style-divider="">
              {/* TV light theme divider line colour, measured rgb(235,235,235). */}
              <div className={cn("h-px w-full", dark ? "bg-[#2a2e39]" : "bg-[#ebebeb]")} />
            </div>
          )}
          {group.map((id) => {
            const active = id === style;
            const availability = chartStyleAvailability(id);
            const disabled = availability !== "renderable";
            const favorite = favorites.includes(id);
            return (
              <div
                key={id}
                role="menuitemradio"
                aria-checked={active}
                aria-disabled={disabled || undefined}
                data-chart-style={id}
                title={availability === "membershipLocked" ? undefined : t(CHART_STYLE_LABEL_KEYS[id])}
                onClick={() => {
                  if (disabled) return;
                  changeStyle(id);
                  close();
                }}
                className={cn(
                  "flex h-[40px] w-full cursor-default select-none items-center rounded-[6px] px-[4px] text-left transition-colors",
                  disabled
                    ? "text-[#b2b2b2] dark:text-[#565e6b]"
                    : active
                      ? "bg-[#222222] text-white"
                      : // Row colour mirrors the TV-measured label colour per
                        // theme (light: pure black; dark: app token until the
                        // TV dark pass measures its own).
                        dark
                        ? "text-ink hover:bg-[#2a2e39]"
                        : "text-black hover:bg-[#f2f2f2]",
                )}
              >
                <span className="flex size-[28px] shrink-0 items-center justify-center">
                  <ChartStyleGlyph style={id} size={28} />
                </span>
                <span className="pl-[4px]">{t(CHART_STYLE_LABEL_KEYS[id])}</span>
                <button
                  type="button"
                  data-chart-style-star=""
                  disabled={disabled}
                  aria-label={t(favorite ? "chartStyle.unfavorite" : "chartStyle.favorite")}
                  aria-pressed={favorite}
                  onClick={(event) => {
                    // The row itself applies the style and closes the menu;
                    // the star only toggles the mark (TV measured behaviour).
                    event.stopPropagation();
                    toggleFavorite(id);
                  }}
                  className="ml-auto mr-[5px] flex size-[18px] shrink-0 items-center justify-center"
                >
                  <ChartStyleStar filled={favorite} size={18} />
                </button>
              </div>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}
