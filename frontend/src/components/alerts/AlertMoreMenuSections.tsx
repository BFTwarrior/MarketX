import type { AlertDisplayOptions } from "./AlertPanelRows";
import type { AlertKindFilter, PanelCopy } from "./AlertPanelMenuItems";
import { MenuButton, MenuChoice, MenuToggle, SectionLabel } from "./AlertPanelMenuItems";
import type { AlertPanelStatusFilter } from "./alertPanelModel";

export function AlertMenuStatusSection({
  copy,
  alertCount,
  activeCount,
  inactiveCount,
  statusFilter,
  onStatusFilterChange,
}: {
  copy: PanelCopy;
  alertCount: number;
  activeCount: number;
  inactiveCount: number;
  statusFilter: AlertPanelStatusFilter;
  onStatusFilterChange: (value: AlertPanelStatusFilter) => void;
}) {
  return (
    <>
      <SectionLabel>{copy("alerts")}</SectionLabel>
      <MenuChoice
        label={copy("allCount", { count: alertCount })}
        selected={statusFilter === "all"}
        onClick={() => onStatusFilterChange("all")}
      />
      <MenuChoice
        label={copy("activeCount", { count: activeCount })}
        selected={statusFilter === "active"}
        onClick={() => onStatusFilterChange("active")}
      />
      <MenuChoice
        label={copy("inactiveCount", { count: inactiveCount })}
        selected={statusFilter === "inactive"}
        onClick={() => onStatusFilterChange("inactive")}
      />
      <div className="my-1 border-t border-terminal-border" />
    </>
  );
}

export function AlertMenuFilterSection({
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
      <MenuButton disabled onClick={() => undefined}>
        {copy("alertQuota")}
      </MenuButton>
      <div className="my-1 border-t border-terminal-border" />
    </>
  );
}

export function AlertMenuDisplaySection({
  copy,
  display,
  onDisplayChange,
}: {
  copy: PanelCopy;
  display: AlertDisplayOptions;
  onDisplayChange: (key: keyof AlertDisplayOptions) => void;
}) {
  return (
    <>
      <SectionLabel>{copy("displayOptions")}</SectionLabel>
      {(
        [
          ["customName", "customName"],
          ["message", "message"],
          ["sourceIcon", "sourceIcon"],
          ["symbolLogo", "symbolLogo"],
          ["lastTriggered", "lastTriggered"],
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

export function AlertMenuActions({
  copy,
  inactiveCount,
  activeCount,
  alertCount,
  close,
  onRestartInactive,
  onPauseAll,
  onDeleteInactive,
  onDeleteAllAlerts,
  onAlertSettings,
}: {
  copy: PanelCopy;
  inactiveCount: number;
  activeCount: number;
  alertCount: number;
  close: () => void;
  onRestartInactive: () => void;
  onPauseAll: () => void;
  onDeleteInactive: () => void;
  onDeleteAllAlerts: () => void;
  onAlertSettings: () => void;
}) {
  return (
    <>
      <MenuButton
        disabled={inactiveCount === 0}
        onClick={() => {
          close();
          onRestartInactive();
        }}
      >
        {copy("restartInactive")}
      </MenuButton>
      <MenuButton
        disabled={activeCount === 0}
        onClick={() => {
          close();
          onPauseAll();
        }}
      >
        {copy("pauseAll")}
      </MenuButton>
      <MenuButton
        disabled={inactiveCount === 0}
        onClick={() => {
          close();
          onDeleteInactive();
        }}
      >
        {copy("deleteInactive")}
      </MenuButton>
      <MenuButton
        disabled={alertCount === 0}
        onClick={() => {
          close();
          onDeleteAllAlerts();
        }}
      >
        {copy("deleteAllAlerts")}
      </MenuButton>
      <MenuButton
        onClick={() => {
          close();
          onAlertSettings();
        }}
      >
        {copy("alertSettings")}
      </MenuButton>
    </>
  );
}
