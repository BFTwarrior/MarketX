import type { DrawingIconKey } from "@/types/drawingToolManifest";
import { DrawingToolIcon } from "./DrawingToolIcon";
import { OfficialDrawingToolGlyph } from "./OfficialDrawingToolGlyph";
import { getOfficialDrawingToolGlyph } from "./officialDrawingToolGlyphRegistry";

/** Shared renderer for official menu glyphs with the existing icon fallback for non-menu tools. */
export function DrawingToolGlyph({
  groupId,
  toolId,
  iconKey,
  size = 28,
}: {
  groupId: string;
  toolId: string;
  iconKey: DrawingIconKey;
  size?: number;
}) {
  if (getOfficialDrawingToolGlyph(groupId, toolId)) {
    return <OfficialDrawingToolGlyph groupId={groupId} toolId={toolId} size={size} />;
  }

  return <DrawingToolIcon iconKey={iconKey} size={size} />;
}
