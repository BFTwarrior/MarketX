"use client";

import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { AppLanguage } from "@/i18n/localization";
import { Copy, MoveRight } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import type { DrawingBulkScope } from "../bulk/drawingBulkOperations";
import type { TransferMode } from "./chartDrawingTransfer";
import { MenuAction, TreeButton } from "./ObjectTreeControls";

interface ObjectTreeToolbarProps {
  canGroup: boolean;
  groupsCollapsed?: boolean;
  onToggleGroups?: () => void;
  canUngroup: boolean;
  canCopy: boolean;
  selectedCount: number;
  drawingCount: number;
  onGroup: () => void;
  onClone: () => void;
  onCopy: () => void;
  targets: readonly { id: string; label: string; disabled: boolean }[];
  onTransfer: (mode: TransferMode, targetId: string) => void;
  onLock: (scope: DrawingBulkScope) => void;
  onHide: (scope: DrawingBulkScope) => void;
  onDelete: (scope: DrawingBulkScope) => void;
  onUngroup: () => void;
}

const moveToChartLabels: Record<AppLanguage, string> = {
  en: "Move to chart",
  zh: "移动到图表",
  "zh-TW": "移動到圖表",
  ja: "チャートに移動",
  vi: "Chuyển đến biểu đồ",
  ko: "차트로 이동",
};

export function ObjectTreeToolbar(props: ObjectTreeToolbarProps) {
  const { t, language } = useI18n();
  const [openMenu, setOpenMenu] = useState<TransferMode | "manage" | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    if (openMenu !== "manage" && !props.selectedCount) {
      setOpenMenu(null);
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (menuRef.current?.contains(target)) return;
      const trigger = target.closest("button[aria-expanded]");
      if (trigger && toolbarRef.current?.contains(trigger)) return;
      setOpenMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu, props.selectedCount]);

  const toggleMenu = (menu: TransferMode | "manage") => {
    setOpenMenu((current) => current === menu ? null : menu);
  };
  const closeMenu = () => setOpenMenu(null);
  const selectedDisabled = props.selectedCount === 0;
  const allDisabled = props.drawingCount === 0;

  return (
    <div ref={toolbarRef} className="relative flex h-[38px] shrink-0 items-center justify-between border-b border-terminal-border px-2">
      <div className="flex items-center">
        <TreeButton label={t("objectTree.groupSelected")} disabled={!props.canGroup} onClick={() => { closeMenu(); props.onGroup(); }}>
          <TvFolderPlusIcon />
        </TreeButton>
        <TreeButton
          label={t("drawingToolbar.clone")}
          disabled={props.selectedCount !== 1}
          onClick={() => { closeMenu(); props.onClone(); }}
        >
          <CloneDrawingIcon />
        </TreeButton>
        <TreeButton
          label={t(props.groupsCollapsed ? "objectTree.expandGroup" : "objectTree.collapseGroup")}
          disabled={!props.onToggleGroups}
          onClick={() => { closeMenu(); props.onToggleGroups?.(); }}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="m14 5 7.5 6.5h-15L14 5Zm0 18-7.5-6.5h15L14 23Z" strokeLinejoin="round" />
          </svg>
        </TreeButton>
        {!selectedDisabled && <>
          <div>
            <TreeButton label={t("drawingToolbar.copy")} disabled={(!props.canCopy && !props.targets.some((target) => !target.disabled))} aria-expanded={openMenu === "copy"} onClick={() => toggleMenu("copy")}>
              <Copy size={18} />
            </TreeButton>
            {openMenu === "copy" && <TransferMenu mode="copy" targets={props.targets} onTransfer={props.onTransfer} onClose={closeMenu} menuRef={menuRef} clipboardLabel={t("drawingToolbar.copy")} clipboardDisabled={!props.canCopy} onCopy={props.onCopy} />}
          </div>
          <div>
            <TreeButton label={moveToChartLabels[language]} disabled={!props.targets.some((target) => !target.disabled)} aria-expanded={openMenu === "move"} onClick={() => toggleMenu("move")}>
              <MoveRight size={18} />
            </TreeButton>
            {openMenu === "move" && <TransferMenu mode="move" targets={props.targets} onTransfer={props.onTransfer} onClose={closeMenu} menuRef={menuRef} />}
          </div>
        </>}
      </div>

      <div>
        <TreeButton
          label={t("drawing.manageAll")}
          aria-expanded={openMenu === "manage"}
          onClick={() => toggleMenu("manage")}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M11 21.5H4.5v-16H10l2 2h9.5v3h-17M14 24l-1-1 1-3 8-8 2 2-8 8-3 1M13 16l8 8m-9-9 3 1-2 2-1-3Zm7 7 4-4" />
          </svg>
        </TreeButton>
        {openMenu === "manage" && (
          <div ref={menuRef} className="popover-panel absolute right-2 top-full z-50 w-48 max-w-[calc(100vw-16px)] rounded-sm border border-terminal-border bg-terminal-panel-2 p-1 shadow-xl">
            <MenuAction label={t("objectTree.lockSelected")} disabled={selectedDisabled} onClick={() => runMenuAction(props.onLock, { kind: "selected" }, closeMenu)} />
            <MenuAction label={t("objectTree.hideSelected")} disabled={selectedDisabled} onClick={() => runMenuAction(props.onHide, { kind: "selected" }, closeMenu)} />
            <MenuAction label={t("objectTree.deleteSelected")} disabled={selectedDisabled} onClick={() => runMenuAction(props.onDelete, { kind: "selected" }, closeMenu)} />
            <div className="my-1 border-t border-terminal-border" />
            <MenuAction label={t("drawing.lockAllFull")} disabled={allDisabled} onClick={() => runMenuAction(props.onLock, { kind: "all" }, closeMenu)} />
            <MenuAction label={t("drawing.hideAllFull")} disabled={allDisabled} onClick={() => runMenuAction(props.onHide, { kind: "all" }, closeMenu)} />
            <MenuAction label={t("drawing.removeAllFull")} disabled={allDisabled} onClick={() => runMenuAction(props.onDelete, { kind: "all" }, closeMenu)} />
            <MenuAction label={t("objectTree.ungroupSelected")} disabled={!props.canUngroup} onClick={() => runSimpleMenuAction(props.onUngroup, closeMenu)} />
          </div>
        )}
      </div>
    </div>
  );
}

function TransferMenu({ mode, targets, onTransfer, onClose, clipboardLabel, clipboardDisabled, onCopy, menuRef }: {
  mode: TransferMode;
  menuRef: RefObject<HTMLDivElement | null>;
  targets: readonly { id: string; label: string; disabled: boolean }[];
  onTransfer: (mode: TransferMode, id: string) => void;
  onClose: () => void;
  clipboardLabel?: string;
  clipboardDisabled?: boolean;
  onCopy?: () => void;
}) {
  return (
    <div ref={menuRef} className="popover-panel absolute right-2 top-full z-50 w-48 max-w-[calc(100vw-16px)] rounded-sm border border-terminal-border bg-terminal-panel-2 p-1 shadow-xl">
      {onCopy && <MenuAction label={clipboardLabel ?? ""} disabled={clipboardDisabled} onClick={() => { onClose(); onCopy(); }} />}
      {targets.map((target) => <MenuAction key={target.id} label={target.label} disabled={target.disabled} onClick={() => { onClose(); onTransfer(mode, target.id); }} />)}
    </div>
  );
}

function runMenuAction(
  action: (scope: DrawingBulkScope) => void,
  scope: DrawingBulkScope,
  close: () => void,
) {
  close();
  action(scope);
}

function runSimpleMenuAction(action: () => void, close: () => void) {
  close();
  action();
}

function CloneDrawingIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
      <rect x="9.5" y="5.5" width="13" height="13" rx="1" />
      <path d="M8 9.5H6.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V20" />
    </svg>
  );
}

function TvFolderPlusIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 6C4.67 6 4 6.67 4 7.5V20.5c0 .83.67 1.5 1.5 1.5H16v-1H5.5a.5.5 0 0 1-.5-.5V12h16v1h1V9.5c0-.83-.67-1.5-1.5-1.5h-8.8L9.86 6.15 9.71 6H5.5zM21 11H5V7.5c0-.28.22-.5.5-.5h3.8l1.85 1.85.14.15h9.21c.28 0 .5.22.5.5V11zm1 11v-3h3v-1h-3v-3h-1v3h-3v1h3v3h1z"
      />
    </svg>
  );
}
