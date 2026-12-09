import { OFFICIAL_DRAWING_TOOL_GLYPHS } from "./officialDrawingToolGlyphs";

export type OfficialDrawingMenuGroup = keyof typeof OFFICIAL_DRAWING_TOOL_GLYPHS.groups;

export interface OfficialDrawingToolGlyphData {
  readonly id: string;
  readonly label: string;
  readonly svg: string;
}

const groups = OFFICIAL_DRAWING_TOOL_GLYPHS.groups as Readonly<
  Record<string, readonly OfficialDrawingToolGlyphData[]>
>;

const OFFICIAL_GLYPHS_BY_GROUP = new Map<string, Map<string, OfficialDrawingToolGlyphData>>(
  Object.entries(groups).map(([groupId, tools]) => [
    groupId,
    new Map(tools.map((tool) => [tool.id, tool])),
  ]),
);

/** Returns a group-scoped glyph because TradingView can use different art for a shared tool ID. */
export function getOfficialDrawingToolGlyph(
  groupId: string,
  toolId: string,
): OfficialDrawingToolGlyphData | undefined {
  return OFFICIAL_GLYPHS_BY_GROUP.get(groupId)?.get(toolId);
}
