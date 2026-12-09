/** Chart areas; menu glyphs use pixel-aligned versions of the same arrangements. */
export const CHART_LAYOUT_DEFINITIONS = {
  single: { label: "单图", cells: [[0]] },
  two_horizontal: { label: "左右分栏", cells: [[0,1]] },
  two_vertical: { label: "上下分栏", cells: [[0],[1]] },
  three_columns: { label: "三图并列", cells: [[0,1,2]] },
  three_rows: { label: "三图上下", cells: [[0],[1],[2]] },
  three_left: { label: "三图左大", cells: [[0,1],[0,2]] },
  three_right: { label: "三图右大", cells: [[0,2],[1,2]] },
  three_top: { label: "三图上大", cells: [[0,0],[1,2]] },
  three_bottom: { label: "三图下大", cells: [[0,1],[2,2]] },
  grid_2x2: { label: "四图网格", cells: [[0,1],[2,3]] },
  four_columns: { label: "四图并列", cells: [[0,1,2,3]] },
  four_rows: { label: "四图上下", cells: [[0],[1],[2],[3]] },
  four_left: { label: "四图左大", cells: [[0,1],[0,2],[0,3]] },
  four_right: { label: "四图右大", cells: [[0,3],[1,3],[2,3]] },
  four_top: { label: "四图上大", cells: [[0,0,0],[1,2,3]] },
  four_bottom: { label: "四图下大", cells: [[0,1,2],[3,3,3]] },
  four_left_pair: { label: "四图左双", cells: [[0,1,2,2],[0,1,3,3]] },
  four_right_pair: { label: "四图右双", cells: [[0,0,2,3],[1,1,2,3]] },
  four_rows_pair: { label: "四图双行", cells: [[0,1],[0,1],[2,2],[3,3]] },
} as const;

export type ChartLayoutPreset = keyof typeof CHART_LAYOUT_DEFINITIONS;
export function isKnownChartLayoutPreset(value: unknown): value is ChartLayoutPreset {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CHART_LAYOUT_DEFINITIONS, value);
}
export function chartLayoutGeometry(preset: ChartLayoutPreset) {
  const { cells } = CHART_LAYOUT_DEFINITIONS[preset];
  const count = Math.max(...cells.flat()) + 1;
  return {
    count, columns: cells[0].length, rows: cells.length,
    gridTemplateAreas: cells.map(row => '"' + row.map(slot => "p" + slot).join(" ") + '"').join(" "),
  };
}
