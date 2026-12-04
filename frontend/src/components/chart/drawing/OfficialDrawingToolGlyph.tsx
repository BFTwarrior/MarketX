import type { CSSProperties } from "react";
import { getOfficialDrawingToolGlyph } from "./officialDrawingToolGlyphRegistry";

function getSvgViewBox(markup: string): string {
  return /<svg\b[^>]*\bviewBox="([^"]+)"/.exec(markup)?.[1] ?? "0 0 28 28";
}

function getSvgFill(markup: string): string | undefined {
  return /<svg\b[^>]*\bfill="([^"]+)"/.exec(markup)?.[1];
}

function getSvgContents(markup: string): string | null {
  return /^<svg\b[^>]*>([\s\S]*)<\/svg>$/.exec(markup)?.[1] ?? null;
}

/**
 * Exact static SVG artwork copied from the user's signed-in TradingView menus.
 * The source asset module is checked for a restricted tag/attribute set by the
 * drawing glyph test; no runtime or user-provided markup reaches this node.
 */
export function OfficialDrawingToolGlyph({
  groupId,
  toolId,
  size = 28,
  className,
  style,
}: {
  groupId: string;
  toolId: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const glyph = getOfficialDrawingToolGlyph(groupId, toolId);
  if (!glyph) return null;

  const contents = getSvgContents(glyph.svg);
  if (contents === null) return null;

  return (
    <svg
      width={size}
      height={size}
      viewBox={getSvgViewBox(glyph.svg)}
      fill={getSvgFill(glyph.svg)}
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: contents }}
    />
  );
}
