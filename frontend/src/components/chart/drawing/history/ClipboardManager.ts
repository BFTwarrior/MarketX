import { uid } from "../../../../utils/id";
import { drawingSyncBinding, type DrawingSyncContext } from "../persistence/drawingSyncScope";
import type { Drawing } from "@/types";
import { decodeDrawingList, encodeDrawingList } from "../persistence/drawingCodec";

export class ClipboardManager {
  private buffer: Drawing[] = [];
  private pendingLocalCopy = false;

  async copy(drawings: readonly Drawing[]): Promise<void> {
    const snapshot = encodeDrawingList(drawings);
    this.buffer = snapshot;
    this.pendingLocalCopy = true;
    await navigator.clipboard.writeText(JSON.stringify(snapshot));
    // A newer copy may have failed while this write was in flight.
    if (this.buffer === snapshot) this.pendingLocalCopy = false;
  }

  async copyText(text: string): Promise<void> {
    const previous = this.buffer;
    await navigator.clipboard.writeText(text);
    if (previous === this.buffer) {
      this.buffer = [];
      this.pendingLocalCopy = false;
    }
  }

  cut(drawings: Drawing[]): Drawing[] {
    void this.copy(drawings).catch(() => {
      // The page buffer still owns the cut drawings.
    });
    return drawings;
  }

  async readOriginals(): Promise<Drawing[]> {
    if (this.pendingLocalCopy) return decodeDrawingList(this.buffer).drawings;
    const previous = this.buffer;
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch (error) {
      if (!this.hasContent()) throw error;
      return decodeDrawingList(this.buffer).drawings;
    }
    if (this.buffer !== previous) return decodeDrawingList(this.buffer).drawings;
    try {
      return decodeDrawingList(JSON.parse(text)).drawings;
    } catch {
      return [];
    }
  }

  async paste(): Promise<Drawing[]> {
    const drawings = await this.readOriginals();
    return drawings.map((drawing, i) => ({
      ...drawing,
      points: drawing.points.map(point => ({
        ...point,
        time: point.time + (i + 1) * 60,
      })),
    }));
  }

  hasContent(): boolean {
    return this.buffer.length > 0;
  }
}

// The object tree, toolbar and chart context menu share one page-local buffer.
export const drawingClipboard = new ClipboardManager();

// Paste creates new objects. Preserve coordinates and scope, never source identities.
export function preparePastedDrawings(drawings: readonly Drawing[], target: DrawingSyncContext): Drawing[] {
  const groups = new Map<string, string>();
  return drawings.map(drawing => {
    const { sync, group, ...source } = drawing;
    const copy: Drawing = { ...source, id: uid("dw"), clientRevision: 0, updatedAt: Date.now() };
    delete copy.serverRevision;
    delete copy.execution;
    if (sync) copy.sync = drawingSyncBinding(sync.mode, target);
    if (group) {
      const id = groups.get(group.id) ?? uid("group");
      groups.set(group.id, id);
      copy.group = { ...group, id };
    }
    return copy;
  });
}
