import type { LogDisplayOptions } from "./AlertPanelRows";
import type { AlertKindFilter, PanelCopy } from "./AlertPanelMenuItems";
import { MenuChoice, MenuToggle, SectionLabel } from "./AlertPanelMenuItems";

export function LogMenuFilterSection({
  copy,
  currentSymbolOnly,
  onCurrentSymbolOnlyChange,
  kindFilter,
  onKindFilterChange,
}: {
  copy: PanelCopy;
  currentSymbolOnly: boolean;
  onCurrentSymbolOnlyChange: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  onKindFilterChange: (value: AlertKindFilter) => void;
}) {
  return (
    <>
      <SectionLabel>{copy("filterEvents")}</SectionLabel>
      <MenuToggle
        label={copy("currentSymbol")}
        checked={currentSymbolOnly}
        onClick={() => onCurrentSymbolOnlyChange(!currentSymbolOnly)}
      />
      <MenuToggle label={copy("currentTimeframe")} checked={false} disabled onClick={() => undefined} />
      <MenuChoice
        label={copy("allTypes")}
        selected={kindFilter === "all"}
        onClick={() => onKindFilterChange("all")}
      />
      <MenuChoice
        label={copy("price")}
        selected={kindFilter === "price"}
        onClick={() => onKindFilterChange("price")}
      />
      <MenuChoice label={copy("technicalIndicators")} selected={false} disabled onClick={() => undefined} />
      <MenuChoice label={copy("watchlist")} selected={false} disabled onClick={() => undefined} />
      <div className="my-1 border-t border-terminal-border" />
    </>
  );
}

export function LogMenuDisplaySection({
  copy,
  display,
  onDisplayChange,
}: {
  copy: PanelCopy;
  display: LogDisplayOptions;
  onDisplayChange: (key: keyof LogDisplayOptions) => void;
}) {
  return (
    <>
      <SectionLabel>{copy("displayOptions")}</SectionLabel>
      {(
        [
          ["customName", "customName"],
          ["message", "message"],
          ["symbolLogo", "symbolLogo"],
          ["webhookStatus", "webhookStatus"],
        ] as const
      ).map(([key, label]) => (
        <MenuToggle
          key={key}
          label={copy(label)}
          checked={display[key]}
          onClick={() => onDisplayChange(key)}
        />
      ))}
      <div className="my-1 border-t border-terminal-border" />
    </>
  );
}
