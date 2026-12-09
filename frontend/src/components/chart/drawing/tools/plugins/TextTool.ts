/**
 * TextTool - renders and hit-tests a text annotation.
 */
import type { Drawing } from "@/types";
import type { HitResult, HitTestProjector } from "../../hittest/HitTestEngine";
import type { Projector } from "../../drawingRenderer";
import {
  type DrawingToolPlugin,
  registerTool,
  defaultMovePoints,
} from "../ToolRegistry";
import { canvasFont } from "./shared";

const WRAP_WIDTH = 220;
const TEXT_PAD_X = 4;
const TEXT_PAD_Y = 3;

type TextBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  fs: number;
  lineHeight: number;
  lines: string[];
  aligned: boolean;
};

function textLines(d: Drawing) {
  const text = d.text ?? "";
  return text.length > 0 ? text.split("\n") : [""];
}

/** Approximate width that treats CJK as full-width instead of Latin 0.55em. */
function approximateTextWidth(text: string, fs: number) {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60);
    width += fs * (wide ? 1 : 0.55);
  }
  return width;
}

/**
 * Wrap a line by measured width; word boundaries first, then CJK characters.
 * A token longer than the wrap width is deliberately force-broken at a
 * character boundary (the safe fallback, not a claim that words are never
 * split). A shrink/overflow product decision can replace this policy later.
 */
function wrapLineByWidth(
  line: string,
  fs: number,
  measure: (text: string) => number,
) {
  if (!line || measure(line) <= WRAP_WIDTH) return [line];
  const words = line.split(/(\s+)/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current + word;
    if (current && measure(next) > WRAP_WIDTH) {
      lines.push(current.trimEnd());
      current = word.trimStart();
    } else {
      current = next;
    }
    while (current && measure(current) > WRAP_WIDTH) {
      let cut = current.length - 1;
      while (cut > 1 && measure(current.slice(0, cut)) > WRAP_WIDTH) cut--;
      if (cut <= 0) break;
      lines.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }
  if (current) lines.push(current.trimEnd());
  return lines.length > 0 ? lines : [line];
}

function visualTextLines(
  d: Drawing,
  fs: number,
  measure: (text: string) => number = (text) => approximateTextWidth(text, fs),
) {
  const lines = textLines(d);
  if (!d.textWrap) return lines;
  return lines.flatMap((line) => wrapLineByWidth(line, fs, measure));
}

function layoutTextBox(
  d: Drawing,
  x: number,
  y: number,
  lines: string[],
  width: number,
  fs: number,
): TextBox {
  const lineHeight = fs * 1.22;
  const w = Math.max(20, width);
  const h = fs + Math.max(0, lines.length - 1) * lineHeight + fs * 0.25;
  const aligned = d.textHAlign !== undefined || d.textVAlign !== undefined;
  if (!aligned) {
    return { x, y: y - fs, w, h, fs, lineHeight, lines, aligned: false };
  }
  const hAlign = d.textHAlign ?? "left";
  const vAlign = d.textVAlign ?? "top";
  return {
    x: hAlign === "left" ? x : hAlign === "right" ? x - w : x - w / 2,
    y: vAlign === "top" ? y : vAlign === "bottom" ? y - h : y - h / 2,
    w,
    h,
    fs,
    lineHeight,
    lines,
    aligned: true,
  };
}

function approximateTextBox(d: Drawing, x: number, y: number): TextBox {
  const fs = d.fontSize ?? 13;
  const lines = visualTextLines(d, fs);
  const width = Math.max(
    20,
    ...lines.map((line) => approximateTextWidth(line || " ", fs)),
  );
  return layoutTextBox(d, x, y, lines, width, fs);
}

function measuredTextBox(
  g: CanvasRenderingContext2D,
  d: Drawing,
  x: number,
  y: number,
): TextBox {
  const fs = d.fontSize ?? 13;
  const measure = (text: string) => g.measureText(text).width;
  const lines = visualTextLines(d, fs, measure);
  const width = Math.max(20, ...lines.map((line) => measure(line || " ")));
  return layoutTextBox(d, x, y, lines, width, fs);
}

const plugin: DrawingToolPlugin = {
  tool: "text",
  minPoints: 1,
  render(
    g: CanvasRenderingContext2D,
    d: Drawing,
    proj: Projector,
    selected: boolean,
  ) {
    const x = proj.toX(d.points[0].time);
    const y = proj.toY(d.points[0].price);
    if (x == null || y == null) return;

    const fs = d.fontSize ?? 13;
    g.save();
    g.font = canvasFont(fs, { bold: d.bold, italic: d.italic });
    const box = measuredTextBox(g, d, x, y);
    if (d.textBackground || d.textBorder) {
      const bx = box.x - TEXT_PAD_X;
      const by = box.y - TEXT_PAD_Y;
      const bw = box.w + TEXT_PAD_X * 2;
      const bh = box.h + TEXT_PAD_Y * 2;
      if (d.textBackground) {
        g.fillStyle = d.textBackgroundColor || "rgba(54,58,69,0.85)";
        g.fillRect(bx, by, bw, bh);
      }
      if (d.textBorder) {
        g.strokeStyle = d.textBorderColor || d.color;
        g.lineWidth = 1;
        g.setLineDash([]);
        g.strokeRect(bx, by, bw, bh);
      }
    }
    g.fillStyle = d.textColor || d.color;
    if (box.aligned) {
      const hAlign = d.textHAlign ?? "left";
      g.textAlign = hAlign;
      g.textBaseline = "top";
    } else {
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
    }
    for (const [index, line] of box.lines.entries()) {
      const tx = box.aligned
        ? d.textHAlign === "right"
          ? box.x + box.w
          : d.textHAlign === "center"
            ? box.x + box.w / 2
            : box.x
        : x;
      const ty = box.aligned ? box.y + index * box.lineHeight : y + index * box.lineHeight;
      g.fillText(line, tx, ty);
    }
    if (selected) {
      g.strokeStyle = "#2962ff";
      g.lineWidth = 1.5;
      g.setLineDash([]);
      g.strokeRect(box.x - 3, box.y - 3, box.w + 6, box.h + 6);
    }
    g.restore();
  },
  hitTest(
    d: Drawing,
    px: number,
    py: number,
    toX: HitTestProjector,
    toY: HitTestProjector,
  ): HitResult[] {
    const x = toX(d.points[0].time);
    const y = toY(d.points[0].price);
    if (x == null || y == null) return [];

    const box = approximateTextBox(d, x, y);
    if (
      px >= box.x - 4 &&
      px <= box.x + box.w + 4 &&
      py >= box.y - 4 &&
      py <= box.y + box.h + 4
    ) {
      return [
        {
          drawing: d,
          target: "body",
          distance: Math.max(2, Math.abs(y - (box.y + box.h / 2))),
        },
      ];
    }
    return [];
  },
  movePoints: defaultMovePoints,
  getAnchors: () => [],
  boundingBox(d: Drawing, toX: HitTestProjector, toY: HitTestProjector) {
    const x = toX(d.points[0].time);
    const y = toY(d.points[0].price);
    if (x == null || y == null) return null;
    const box = approximateTextBox(d, x, y);
    return { x: box.x - 4, y: box.y - 4, w: box.w + 8, h: box.h + 8 };
  },
};

registerTool(plugin);
