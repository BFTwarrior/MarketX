"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { replayClientStore } from "@/store/replayClientStore";
import {
  restartActiveReplay,
  setActiveReplayPlaying,
  stepActiveReplay,
} from "@/services/replay/replaySocket";
import {
  cancelReplaySelectionAtom,
  replaySelectionModeAtom,
  type ReplaySelectionMode,
} from "@/store/replayUiState";
import { toggleAlertCenterAtom } from "@/store/uiStore";
import {
  setActiveToolAtom,
  selectedDrawingIdAtom,
  toggleIndicatorAtom,
  editingIndicatorIdAtom,
  activeToolAtom,
  selectDrawingAtom,
  editingDrawingIdAtom,
} from "@/store/chartStore";
import { emit } from "@/utils/bus";
import { getDrawingToolForShortcut } from "@/types/drawingToolManifest";
import { loadIndicatorCatalog } from "@/services/indicatorDefinitions";

type ShortcutStore = ReturnType<typeof getDefaultStore>;
type ReplaySnapshot = ReturnType<typeof replayClientStore.getState>["snapshot"];

/**
 * Global keyboard shortcuts:
 *   Space        play/pause           R       restart replay
 *   →  / ←       next / prev candle   B / S   buy / sell
 *   Shift+→/←    ±10 candles          X       close position
 *   Shift+1–9    switch drawing tools
 *   Digit / ,     open quick interval switcher (QuickTimeframeSwitcher)
 *   Alt+T/H/J/V/C line tools; Alt+Shift+R rectangle
 *   Ctrl/Cmd+Z   undo (prevents browser tab-close)
 *   Ctrl/I       toggle backend-designated primary indicator
 *   Escape       deselect / cancel tool
 *   Alt+A        toggle alert center
 *
 * Delete/Backspace, Ctrl/Cmd+D (duplicate), and Ctrl/Cmd+A (select all) are
 * NOT handled here — see DrawingInteractionManager's own keyboard effect,
 * which is multi-select aware and undo-tracked. Having both here and there
 * caused double-duplication and lost-undo bugs (fixed 2026-07-02).
 *
 * Replay-transport keys are no-ops unless replay is armed. Keys are ignored
 * while typing in inputs.
 */
export function useHotkeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (event.target as HTMLElement)?.isContentEditable
      ) return;

      const store = getDefaultStore();
      const replay = replayClientStore.getState().snapshot;
      const selection = store.get(replaySelectionModeAtom);
      if (handleEscapeShortcut(event, store, selection)) return;
      if (handleDrawingToolShortcut(event, store)) return;
      if (handleModifierShortcut(event, store)) return;
      runReplayAndTradeShortcut(event, replay, selection !== "idle");
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function handleEscapeShortcut(
  event: KeyboardEvent,
  store: ShortcutStore,
  selection: ReplaySelectionMode,
): boolean {
  const mod = event.ctrlKey || event.metaKey;
  if (event.key !== "Escape" || mod) return false;
  if (selection !== "idle") {
    event.preventDefault();
    store.set(cancelReplaySelectionAtom);
    return true;
  }
  if (store.get(editingIndicatorIdAtom) || store.get(editingDrawingIdAtom)) {
    return true;
  }
  if (
    store.get(selectedDrawingIdAtom) ||
    store.get(activeToolAtom) !== "crosshair"
  ) {
    event.preventDefault();
    store.set(selectDrawingAtom, null);
    store.set(setActiveToolAtom, "crosshair");
  }
  return true;
}

function handleDrawingToolShortcut(
  event: KeyboardEvent,
  store: ShortcutStore,
): boolean {
  const shortcutTool = getDrawingToolForShortcut({
    key:
      event.shiftKey && /^Digit[0-9]$/.test(event.code)
        ? event.code.slice("Digit".length)
        : event.key,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
  });
  if (!shortcutTool) return false;
  event.preventDefault();
  store.set(setActiveToolAtom, shortcutTool);
  return true;
}

function handleModifierShortcut(
  event: KeyboardEvent,
  store: ShortcutStore,
): boolean {
  const mod = event.ctrlKey || event.metaKey;
  if (mod && !event.shiftKey && event.key === "z") {
    event.preventDefault();
    // useCommandHistory handles undo via its own listener
    return true;
  }
  if (mod && event.key === "i") {
    event.preventDefault();
    void loadIndicatorCatalog()
      .then((definitions) => definitions.find((item) => item.shortcut === "primary"))
      .then((definition) => {
        if (definition) store.set(toggleIndicatorAtom, definition);
      })
      .catch(() => undefined);
    return true;
  }
  return false;
}

function fireReplayCommand(command: Promise<void>) {
  void command.catch(() => undefined);
}

function runReplayAndTradeShortcut(
  event: KeyboardEvent,
  replay: ReplaySnapshot,
  replaySelecting: boolean,
) {
  switch (event.key) {
    case " ":
      if (replay && !replaySelecting) {
        event.preventDefault();
        fireReplayCommand(setActiveReplayPlaying(replay.status !== "playing"));
      }
      return;
    case "ArrowDown":
      if (replay && event.shiftKey && !replaySelecting) {
        event.preventDefault();
        fireReplayCommand(setActiveReplayPlaying(replay.status !== "playing"));
      }
      return;
    case "ArrowRight":
      if (replay && !replaySelecting) {
        event.preventDefault();
        fireReplayCommand(stepActiveReplay(event.shiftKey ? 10 : 1));
      }
      return;
    case "ArrowLeft":
      if (replay && !replaySelecting) {
        event.preventDefault();
        fireReplayCommand(stepActiveReplay(event.shiftKey ? -10 : -1));
      }
      return;
    case "r":
    case "R":
      if (replay && !replaySelecting) fireReplayCommand(restartActiveReplay());
      return;
    case "a":
    case "A":
      if (event.altKey) {
        event.preventDefault();
        getDefaultStore().set(toggleAlertCenterAtom);
      }
      return;
    case "b":
    case "B":
      emit("trade:buy");
      return;
    case "s":
    case "S":
      emit("trade:sell");
      return;
    case "x":
    case "X":
      emit("trade:close");
      return;
  }
}
