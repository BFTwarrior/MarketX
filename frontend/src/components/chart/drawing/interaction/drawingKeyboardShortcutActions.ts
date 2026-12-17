import {
  DeleteDrawingsCommand,
  DuplicateDrawingCommand,
} from "../history/CommandManager";
import { nudgeDrawingPoints, type DrawingNudgeDirection } from "./drawingNudge";
import type { DrawingKeyboardOptions } from "./useDrawingKeyboardShortcuts";

function handleHistoryKeys(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  const keyLower = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  const isUndoKey = keyLower === "z" || (event.key === "Process" && event.code === "KeyZ");
  if (isUndoKey && modifier && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    options.undo?.();
    return true;
  }
  if (isUndoKey && modifier && event.shiftKey && !event.altKey) {
    event.preventDefault();
    options.redo?.();
    return true;
  }
  if (keyLower === "y" && modifier && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    options.redo?.();
    return true;
  }
  return false;
}

function handleClipboardKeys(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  if (event.key === "c" && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
    event.preventDefault();
    const id = options.getState().selectedDrawingId;
    if (id) {
      options.clipboardRef.current = options.getState().drawings.find((drawing) => drawing.id === id) ?? null;
    }
    return true;
  }
  if (event.key === "v" && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
    event.preventDefault();
    const source = options.clipboardRef.current;
    if (source && options.executeCommand) {
      options.executeCommand(
        new DuplicateDrawingCommand(options.addDrawing, options.removeDrawing, source),
      );
    }
    return true;
  }
  return false;
}

function handleEscapeKey(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  if (event.key !== "Escape") return false;
  const session = options.creationSessionRef.current;
  if (options.machineRef.current.state === "Drawing" && session) {
    options.applyCreationOutcome(session.cancel());
  } else {
    options.reset();
  }
  options.setActiveTool("crosshair");
  return true;
}

function handleSelectAllKey(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  if (!(event.key === "a" && (event.ctrlKey || event.metaKey) && !event.shiftKey)) return false;
  event.preventDefault();
  options.selectAll?.();
  return true;
}

function getNudgeDirection(key: string): DrawingNudgeDirection | undefined {
  return {
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    ArrowDown: "down",
  }[key] as DrawingNudgeDirection | undefined;
}

function createNudgeChanges(
  options: DrawingKeyboardOptions,
  direction: DrawingNudgeDirection,
) {
  const snapshot = options.getState();
  const ids = snapshot.selectedDrawingIds.size > 0
    ? snapshot.selectedDrawingIds
    : snapshot.selectedDrawingId
      ? new Set([snapshot.selectedDrawingId])
      : new Set<string>();
  return snapshot.drawings
    .filter((drawing) =>
      ids.has(drawing.id) && !snapshot.drawingsLocked && !drawing.locked,
    )
    .flatMap((drawing) => {
      const points = nudgeDrawingPoints(
        drawing.points,
        direction,
        snapshot.adapterContext,
      );
      const changed = drawing.points.some((point, index) =>
        point.time !== points[index]?.time || point.price !== points[index]?.price,
      );
      return changed
        ? [{
            id: drawing.id,
            oldPatch: { points: drawing.points },
            newPatch: { points },
          }]
        : [];
    });
}

function handleNudgeKey(
  event: KeyboardEvent,
  tag: string | undefined,
  options: DrawingKeyboardOptions,
): boolean {
  const direction = getNudgeDirection(event.key);
  if (
    !direction || event.ctrlKey || event.metaKey || event.altKey ||
    options.machineRef.current.state !== "Idle" || tag === "BUTTON" ||
    (event.target as HTMLElement)?.isContentEditable
  ) {
    return false;
  }
  const changes = createNudgeChanges(options, direction);
  if (changes.length > 0) {
    event.preventDefault();
    options.commitMoves(changes);
    options.scheduleRedraw();
  }
  return true;
}

function handleDeleteKey(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  if ((event.key !== "Delete" && event.key !== "Backspace") || !options.executeCommand) {
    return false;
  }
  const selectedIds = options.getState().selectedDrawingIds;
  const selected = options.getState().drawings.filter((drawing) => selectedIds.has(drawing.id));
  if (selected.length === 0) return false;
  event.preventDefault();
  options.executeCommand(
    new DeleteDrawingsCommand(
      options.addDrawing,
      options.removeDrawing,
      selected,
      () => options.selectDrawing(null),
      () => undefined,
    ),
  );
  return true;
}

function handleDuplicateKey(event: KeyboardEvent, options: DrawingKeyboardOptions): boolean {
  if (event.key !== "d" || !(event.ctrlKey || event.metaKey)) return false;
  event.preventDefault();
  const id = options.getState().selectedDrawingId;
  if (id) {
    const drawing = options.getState().drawings.find((item) => item.id === id);
    if (drawing && options.executeCommand) {
      options.executeCommand(
        new DuplicateDrawingCommand(
          options.addDrawing,
          options.removeDrawing,
          drawing,
          (copy) => options.selectDrawing(copy.id),
        ),
      );
    }
  }
  return true;
}

export function handleDrawingShortcut(
  event: KeyboardEvent,
  tag: string | undefined,
  options: DrawingKeyboardOptions,
): void {
  options.getState();
  if (handleHistoryKeys(event, options)) return;
  if (handleClipboardKeys(event, options)) return;
  if (handleEscapeKey(event, options)) return;
  if (handleSelectAllKey(event, options)) return;
  if (handleNudgeKey(event, tag, options)) return;
  if (handleDeleteKey(event, options)) return;
  handleDuplicateKey(event, options);
}
