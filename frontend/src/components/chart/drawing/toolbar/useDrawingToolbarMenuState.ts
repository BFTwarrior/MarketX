"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { type DrawingToolbarMenu as Menu } from "./drawingToolbarConstants";

/** Which right-hand submenu of the "more" popover is open. */
export type DrawingToolbarSubMenu = "visual" | "intervals" | null;

/**
 * Popover state machine for the floating drawing toolbar.
 *
 * The toolbar component only renders; every open/close decision lives here so
 * the component can stay declarative and this behaviour can be tested alone.
 */
export interface DrawingToolbarMenuState {
  menu: Menu;
  setMenu: Dispatch<SetStateAction<Menu>>;
  subMenu: DrawingToolbarSubMenu;
  setSubMenu: Dispatch<SetStateAction<DrawingToolbarSubMenu>>;
  popoverLeft: number;
  paletteAnchor: HTMLElement | null;
  barRef: RefObject<HTMLDivElement | null>;
  templateDialogOpen: boolean;
  setTemplateDialogOpen: Dispatch<SetStateAction<boolean>>;
  alertFallbackOpen: boolean;
  setAlertFallbackOpen: Dispatch<SetStateAction<boolean>>;
  /** Opens/closes a popover, measuring the button that triggered it first. */
  toggle: (next: Menu, action?: string) => void;
  /** Closes any open menu and opens the save-template dialog. */
  openTemplateDialog: () => void;
}

/**
 * Owns the toolbar's menu, submenu, pixel anchor, palette anchor and dialog
 * flags, and closes everything whenever the selection or hover target changes.
 */
export function useDrawingToolbarMenuState({
  selectedId,
  selectionKey,
  hoveredDrawingId,
}: {
  selectedId: string | null;
  selectionKey: string;
  hoveredDrawingId?: string | null;
}): DrawingToolbarMenuState {
  const [menu, setMenu] = useState<Menu>(null);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [alertFallbackOpen, setAlertFallbackOpen] = useState(false);
  // TV anchors every popover to the button that opened it (left edge aligned,
  // 2px below the toolbar for menus, 8px for the colour palette).
  const barRef = useRef<HTMLDivElement | null>(null);
  const [popoverLeft, setPopoverLeft] = useState(0);
  const [paletteAnchor, setPaletteAnchor] = useState<HTMLElement | null>(null);
  const [subMenu, setSubMenu] = useState<"visual" | "intervals" | null>(null);

  // Close any open popover when the selection changes / clears.
  useEffect(() => {
    setMenu(null);
    setTemplateDialogOpen(false);
    setAlertFallbackOpen(false);
    setSubMenu(null);
  }, [selectedId, selectionKey, hoveredDrawingId]);

  const toggle = (next: Menu, action?: string) => {
    if (action) {
      const btn = barRef.current?.querySelector<HTMLElement>(
        `[data-drawing-toolbar-action="${action}"]`,
      );
      const bar = barRef.current;
      if (btn && bar) {
        const b = btn.getBoundingClientRect();
        const r = bar.getBoundingClientRect();
        setPopoverLeft(Math.round(b.left - r.left));
      } else {
        setPopoverLeft(0);
      }
      setPaletteAnchor(btn ?? null);
    }
    if (menu === next) {
      setMenu(null);
      return;
    }
    setSubMenu(null);
    setMenu(next);
  };
  const openTemplateDialog = () => {
    setMenu(null);
    setTemplateDialogOpen(true);
  };

  return {
    menu,
    setMenu,
    subMenu,
    setSubMenu,
    popoverLeft,
    paletteAnchor,
    barRef,
    templateDialogOpen,
    setTemplateDialogOpen,
    alertFallbackOpen,
    setAlertFallbackOpen,
    toggle,
    openTemplateDialog,
  };
}
