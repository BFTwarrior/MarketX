"use client";

import { useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { TreeButton } from "./ObjectTreeControls";
import { LayoutDrawingsDialog } from "./LayoutDrawingsDialog";

interface ObjectTreeToolbarProps {
  canGroup: boolean;
  groupsCollapsed?: boolean;
  onToggleGroups?: () => void;
  selectedCount: number;
  onGroup: () => void;
  onClone: () => void;
}

export function ObjectTreeToolbar(props: ObjectTreeToolbarProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div data-tree-toolbar className="relative flex h-[38px] shrink-0 items-center justify-between border-b border-terminal-border px-2">
      <div className="flex items-center">
        <TreeButton label={t("objectTree.groupSelected")} disabled={!props.canGroup} onClick={props.onGroup}>
          <TvFolderPlusIcon />
        </TreeButton>
        <TreeButton
          label={t("drawingToolbar.clone")}
          disabled={!props.selectedCount}
          onClick={props.onClone}
        >
          <CloneDrawingIcon />
        </TreeButton>
        <TreeButton
          label={t(props.groupsCollapsed ? "objectTree.expandGroup" : "objectTree.collapseGroup")}
          disabled={!props.onToggleGroups}
          onClick={props.onToggleGroups}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="m14 5 7.5 6.5h-15L14 5Zm0 18-7.5-6.5h15L14 23Z" strokeLinejoin="round" />
          </svg>
        </TreeButton>
      </div>

      <div>
        <TreeButton
          label={t("drawing.manageAll")}
          aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M11 21.5H4.5v-16H10l2 2h9.5v3h-17M14 24l-1-1 1-3 8-8 2 2-8 8-3 1M13 16l8 8m-9-9 3 1-2 2-1-3Zm7 7 4-4" />
          </svg>
        </TreeButton>
        {open && <LayoutDrawingsDialog close={() => setOpen(false)} />}
      </div>
    </div>
  );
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
