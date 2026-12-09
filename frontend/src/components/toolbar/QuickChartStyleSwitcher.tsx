"use client";

import { useAtomValue } from "jotai";
import { useChartStyleFavorites } from "@/hooks/useChartStyleFavorites";
import { useI18n } from "@/hooks/useI18n";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { CHART_STYLE_LABEL_KEYS, toolbarQuickChartStyles } from "./chartStyleCatalog";
import { ChartStyleGlyph } from "./ChartStyleGlyph";
import { ToolbarButton } from "./ToolbarButton";
import { useChartStyleHistory } from "./useChartStyleHistory";

/**
 * One-click chart-style buttons. When siblings exist, the current style and
 * favourites are shown here beside the style-menu chevron. With one style,
 * ChartStyleMenu itself renders the active glyph as its trigger.
 *
 * TradingView keeps the active style visible beside favourite shortcuts, with
 * the menu chevron in its own narrow slot. Favourite stars remain in the menu.
 *
 *  - The current style is included even when it is not starred, and is never
 *    duplicated when it is also a favourite.
 *  - Remaining favourites follow catalog order, not click order.
 *
 * Unrenderable styles never reach this row (`favoriteChartStyles` drops them):
 * a greyed shortcut in the fastest-access spot is dead weight.
 */
export function QuickChartStyleSwitcher() {
  const { t } = useI18n();
  const settings = useAtomValue(chartSettingsAtom);
  const changeStyle = useChartStyleHistory();
  const { favorites } = useChartStyleFavorites();
  const current = settings.symbol.style;

  const quickStyles = toolbarQuickChartStyles(favorites, current);
  const shortcuts = quickStyles.length > 1 ? quickStyles : [];

  return (
    <div className="flex h-[38px] shrink-0 items-center" data-quick-chart-styles="">
      {shortcuts.map((id) => {
        const active = id === current;
        const label = t(CHART_STYLE_LABEL_KEYS[id]);
        return (
          <ToolbarButton
            key={id}
            size="icon"
            active={active}
            data-quick-chart-style={id}
            data-active={active || undefined}
            aria-label={label}
            aria-pressed={active}
            title={label}
            onClick={() => changeStyle(id)}
          >
            <ChartStyleGlyph style={id} size={28} />
          </ToolbarButton>
        );
      })}
    </div>
  );
}
