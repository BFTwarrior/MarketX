import { Dropdown } from "@/components/ui/Dropdown";
import type { ReactNode } from "react";
import type { AlertDisplayOptions } from "./AlertPanelRows";
import type { AlertKindFilter, PanelCopy } from "./AlertPanelMenuItems";
import { MoreMenuTrigger, NotificationDetails } from "./AlertPanelMenuItems";
import {
  AlertMenuActions,
  AlertMenuDisplaySection,
  AlertMenuFilterSection,
  AlertMenuStatusSection,
} from "./AlertMoreMenuSections";
import type { AlertPanelStatusFilter } from "./alertPanelModel";

export function AlertMoreMenu({
  copy,
  alertCount,
  activeCount,
  inactiveCount,
  statusFilter,
  onStatusFilterChange,
  currentSymbolOnly,
  onCurrentSymbolOnlyChange,
  kindFilter,
  onKindFilterChange,
  display,
  onDisplayChange,
  onRestartInactive,
  onPauseAll,
  onDeleteInactive,
  onDeleteAllAlerts,
  onAlertSettings,
  notifications,
}: {
  copy: PanelCopy;
  alertCount: number;
  activeCount: number;
  inactiveCount: number;
  statusFilter: AlertPanelStatusFilter;
  onStatusFilterChange: (value: AlertPanelStatusFilter) => void;
  currentSymbolOnly: boolean;
  onCurrentSymbolOnlyChange: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  onKindFilterChange: (value: AlertKindFilter) => void;
  display: AlertDisplayOptions;
  onDisplayChange: (key: keyof AlertDisplayOptions) => void;
  onRestartInactive: () => void;
  onPauseAll: () => void;
  onDeleteInactive: () => void;
  onDeleteAllAlerts: () => void;
  onAlertSettings: () => void;
  notifications: ReactNode;
}) {
  return (
    <Dropdown
      align="right"
      width={292}
      panelStyle={{ zIndex: 1000 }}
      panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised py-1 shadow-popover"
      trigger={(isOpen) => <MoreMenuTrigger copy={copy} isOpen={isOpen} />}
    >
      {(close) => (
        <div role="menu" aria-label={copy("more")} className="max-h-[min(70vh,620px)] overflow-y-auto">
          <AlertMenuStatusSection
            copy={copy}
            alertCount={alertCount}
            activeCount={activeCount}
            inactiveCount={inactiveCount}
            statusFilter={statusFilter}
            onStatusFilterChange={onStatusFilterChange}
          />
          <AlertMenuFilterSection
            copy={copy}
            currentSymbolOnly={currentSymbolOnly}
            onCurrentSymbolOnlyChange={onCurrentSymbolOnlyChange}
            kindFilter={kindFilter}
            onKindFilterChange={onKindFilterChange}
          />
          <AlertMenuDisplaySection copy={copy} display={display} onDisplayChange={onDisplayChange} />
          <AlertMenuActions
            copy={copy}
            inactiveCount={inactiveCount}
            activeCount={activeCount}
            alertCount={alertCount}
            close={close}
            onRestartInactive={onRestartInactive}
            onPauseAll={onPauseAll}
            onDeleteInactive={onDeleteInactive}
            onDeleteAllAlerts={onDeleteAllAlerts}
            onAlertSettings={onAlertSettings}
          />
          <NotificationDetails copy={copy}>{notifications}</NotificationDetails>
        </div>
      )}
    </Dropdown>
  );
}
