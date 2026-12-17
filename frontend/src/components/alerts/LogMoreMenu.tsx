import type { ReactNode } from "react";
import { Dropdown } from "@/components/ui/Dropdown";
import type { AlertPanelLogRow as AlertPanelLogEntry } from "./alertPanelModel";
import type { LogDisplayOptions } from "./AlertPanelRows";
import type { AlertKindFilter, PanelCopy } from "./AlertPanelMenuItems";
import { MenuButton, MoreMenuTrigger, NotificationDetails } from "./AlertPanelMenuItems";
import { LogMenuDisplaySection, LogMenuFilterSection } from "./LogMoreMenuSections";

export function LogMoreMenu({
  copy,
  logRows,
  currentSymbolOnly,
  onCurrentSymbolOnlyChange,
  kindFilter,
  onKindFilterChange,
  display,
  onDisplayChange,
  onDownload,
  onAlertSettings,
  notifications,
}: {
  copy: PanelCopy;
  logRows: readonly AlertPanelLogEntry[];
  currentSymbolOnly: boolean;
  onCurrentSymbolOnlyChange: (value: boolean) => void;
  kindFilter: AlertKindFilter;
  onKindFilterChange: (value: AlertKindFilter) => void;
  display: LogDisplayOptions;
  onDisplayChange: (key: keyof LogDisplayOptions) => void;
  onDownload: () => void;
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
          <MenuButton
            disabled={logRows.length === 0}
            onClick={() => {
              close();
              onDownload();
            }}
          >
            {copy("downloadCsv")}
          </MenuButton>
          <div className="my-1 border-t border-terminal-border" />
          <LogMenuFilterSection
            copy={copy}
            currentSymbolOnly={currentSymbolOnly}
            onCurrentSymbolOnlyChange={onCurrentSymbolOnlyChange}
            kindFilter={kindFilter}
            onKindFilterChange={onKindFilterChange}
          />
          <LogMenuDisplaySection copy={copy} display={display} onDisplayChange={onDisplayChange} />
          <MenuButton
            onClick={() => {
              close();
              onAlertSettings();
            }}
          >
            {copy("alertSettings")}
          </MenuButton>
          <NotificationDetails copy={copy}>{notifications}</NotificationDetails>
        </div>
      )}
    </Dropdown>
  );
}
