import type { ChartLayoutPreset } from "../chart/chartLayoutGeometry";

/** Measured icon order; preset IDs remain the persistence contract. */
export const LAYOUT_GLYPH_ORDER: readonly ChartLayoutPreset[] = [
  "single", "two_horizontal", "two_vertical",
  "three_columns", "three_rows", "three_left", "three_right", "three_bottom", "three_top",
  "grid_2x2", "four_rows", "four_columns", "four_left", "four_right",
  "four_top", "four_bottom", "four_left_pair", "four_right_pair", "four_rows_pair",
];

type Divider = readonly [x: number, y: number, width: number, height: number];
const DIVIDERS: Record<ChartLayoutPreset, readonly Divider[]> = {
  single: [],
  two_horizontal: [[9, 1, 1, 15]],
  two_vertical: [[1, 8, 17, 1]],
  three_columns: [[6, 1, 1, 15], [12, 1, 1, 15]],
  three_rows: [[1, 5, 17, 1], [1, 11, 17, 1]],
  three_left: [[9, 1, 1, 15], [10, 8, 8, 1]],
  three_right: [[9, 1, 1, 15], [1, 8, 8, 1]],
  three_bottom: [[1, 8, 17, 1], [9, 1, 1, 7]],
  three_top: [[1, 8, 17, 1], [9, 9, 1, 7]],
  grid_2x2: [[9, 1, 1, 15], [1, 8, 17, 1]],
  four_rows: [[1, 4, 17, 1], [1, 8, 17, 1], [1, 12, 17, 1]],
  four_columns: [[4, 1, 1, 15], [9, 1, 1, 15], [14, 1, 1, 15]],
  four_left: [[9, 1, 1, 15], [10, 5, 8, 1], [10, 11, 8, 1]],
  four_right: [[10, 1, 1, 15], [1, 5, 9, 1], [1, 11, 9, 1]],
  four_top: [[1, 8, 17, 1], [6, 9, 1, 7], [12, 9, 1, 7]],
  four_bottom: [[1, 8, 17, 1], [6, 1, 1, 7], [12, 1, 1, 7]],
  four_left_pair: [[5, 1, 1, 15], [10, 1, 1, 15], [11, 8, 7, 1]],
  four_right_pair: [[8, 1, 1, 15], [13, 1, 1, 15], [1, 8, 7, 1]],
  four_rows_pair: [[1, 8, 17, 1], [1, 12, 17, 1], [9, 1, 1, 7]],
};

/** One-pixel filled separators avoid the doubled strokes of per-cell rects. */
export function layoutGlyphDividers(preset: ChartLayoutPreset): readonly Divider[] {
  return DIVIDERS[preset];
}
