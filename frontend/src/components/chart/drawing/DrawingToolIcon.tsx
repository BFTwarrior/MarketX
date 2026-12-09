import {
  ArrowBigUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChartCandlestick,
  ChartNoAxesColumn,
  Circle,
  CircleDot,
  Crosshair,
  Eraser,
  GitBranch,
  GitFork,
  Highlighter,
  Minus,
  MapPin,
  MousePointer2,
  MoveVertical,
  Paintbrush,
  PenLine,
  PenTool,
  Presentation,
  Ruler,
  Smile,
  Spline,
  Shell,
  Square,
  Target,
  Triangle,
  TrendingUp,
  Type,
  Waypoints,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { DrawingIconKey } from "@/types/drawingToolManifest";

/**
 * One icon map for every drawing-tool presentation. The desktop rail and the
 * touch palette intentionally consume the same manifest icon key so a new tool
 * cannot silently render in one platform only.
 */
const DRAWING_ICONS: Record<DrawingIconKey, LucideIcon> = {
  cursor: MousePointer2,
  target: Target,
  eraser: Eraser,
  ruler: Ruler,
  trend: TrendingUp,
  ray: ArrowUpRight,
  branch: GitBranch,
  triangle: Triangle,
  horizontal: Minus,
  vertical: MoveVertical,
  crosshair: Crosshair,
  square: Square,
  circle: Circle,
  pen: PenTool,
  spline: Spline,
  path: Waypoints,
  doubleCurve: PenLine,
  fib: GitFork,
  fibExtension: ArrowBigUp,
  long: ChartCandlestick,
  short: ChartNoAxesColumn,
  brush: Paintbrush,
  highlighter: Highlighter,
  arrowUpRight: ArrowUpRight,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  text: Type,
  emoji: Smile,
  dot: CircleDot,
  presentation: Presentation,
  magic: WandSparkles,
  pin: MapPin,
  spiral: Shell,
  tvTrendline: TrendingUp,
  tvRay: ArrowUpRight,
  tvInfoLine: Ruler,
  tvExtendedLine: GitBranch,
  tvTrendAngle: Triangle,
  tvHorizontal: Minus,
  tvHorizontalRay: Minus,
  tvVertical: MoveVertical,
  tvCrossline: Crosshair,
  tvParallelChannel: TrendingUp,
  tvRegressionTrend: TrendingUp,
  tvFlatTopBottom: TrendingUp,
  tvDisjointChannel: TrendingUp,
  tvPitchfork: GitFork,
  tvSchiffPitchfork: GitFork,
  tvModifiedSchiffPitchfork: GitFork,
  tvInsidePitchfork: GitFork,
  tvFibRetracement: GitFork,
  tvFibExtension: TrendingUp,
  tvFibChannel: TrendingUp,
  tvFibTimeZone: MoveVertical,
  tvFibSpeedFan: Waypoints,
  tvTrendFibTime: ChartNoAxesColumn,
  tvFibCircles: CircleDot,
  tvFibSpiral: Shell,
  tvFibSpeedArcs: Circle,
  tvFibWedge: Triangle,
  tvPitchfan: GitFork,
  tvGannBox: Square,
  tvGannSquareFixed: Square,
  tvGannSquare: Square,
  tvGannFan: Waypoints,
};

/** TradingView line-menu glyphs from the logged-in reference UI. */
function renderTrendGlyph(iconKey: DrawingIconKey, size: number): ReactNode | null {
  const glyphs: Partial<Record<DrawingIconKey, ReactNode>> = {
    tvTrendline: <path d="M7.354 21.354l14-14-.707-.707-14 14zM22.5 7c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25z" />,
    tvRay: <path d="M8.354 20.354l5-5-.707-.707-5 5zM16.354 12.354l8-8-.707-.707-8 8zM14.5 15c.828 0 1.5-.672 1.5-1.5S15.328 12 14.5 12 13 12.672 13 13.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5S15.881 16 14.5 16zM6.5 23c.828 0 1.5-.672 1.5-1.5S7.328 20 6.5 20 5 20.672 5 21.5 5.672 23 6.5 23zm0 1C5.119 24 4 22.881 4 21.5S5.119 19 6.5 19 9 20.119 9 21.5 7.881 24 6.5 24z" />,
    tvInfoLine: <><path fillRule="evenodd" d="M22.4989 4C21.6705 4 20.9989 4.67157 20.9989 5.5c0 .41456.1675.78904.4398 1.06106.2719.27176.6461.43894 1.0602.43894.8285 0 1.5-.67157 1.5-1.5S23.3274 4 22.4989 4ZM19.9989 5.5C19.9989 4.11929 21.1182 3 22.4989 3s2.5 1.11929 2.5 2.5-1.1193 2.5-2.5 2.5c-.509 0-.983-.1525-1.378-.41383L7.58575 21.1214C7.84733 21.5165 8 21.9907 8 22.5 8 23.8807 6.88071 25 5.5 25S3 23.8807 3 22.5 4.11929 20 5.5 20c.50932 0 .98351.1527 1.37864.4143L20.4136 6.87929C20.1518 6.48403 19.9989 6.0096 19.9989 5.5ZM5.5 21C4.67157 21 4 21.6716 4 22.5S4.67157 24 5.5 24 7 23.3284 7 22.5 6.32843 21 5.5 21Z" /><path d="M16 19.5C16 18.1193 17.1193 17 18.5 17h5c1.3807 0 2.5 1.1193 2.5 2.5v3c0 1.3807-1.1193 2.5-2.5 2.5h-5c-1.3807 0-2.5-1.1193-2.5-2.5v-3ZM18.5 18c-.8284 0-1.5.6716-1.5 1.5v3c0 .8284.6716 1.5 1.5 1.5h5c.8284 0 1.5-.6716 1.5-1.5v-3c0-.8284-.6716-1.5-1.5-1.5h-5Z" /></>,
    tvExtendedLine: <path d="M4.354 25.354l5-5-.707-.707-5 5zM12.354 17.354l5-5-.707-.707-5 5zM20.354 9.354l5-5-.707-.707-5 5zM18.5 12c.828 0 1.5-.672 1.5-1.5S19.328 9 18.5 9 17 9.672 17 10.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5S17.119 8 18.5 8 21 9.119 21 10.5 19.881 13 18.5 13zM10.5 20c.828 0 1.5-.672 1.5-1.5S11.328 17 10.5 17 9 17.672 9 18.5s.672 1.5 1.5 1.5zm0 1C9.119 21 8 19.881 8 18.5S9.119 16 10.5 16s2.5 1.119 2.5 2.5S11.881 21 10.5 21z" />,
    tvTrendAngle: <path d="M15.5 22.5c0-2.697-1.073-5.225-2.947-7.089l-.705.709c1.687 1.679 2.652 3.952 2.652 6.38h1zM7.354 21.354l14-14-.707-.707-14 14zM7.5 23h16.5v-1H7.5zM22.5 7c.828 0 1.5-.672 1.5-1.5S23.328 4 22.5 4 21 4.672 21 5.5 21.672 7 22.5 7zm0 1C21.119 8 20 6.881 20 5.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25z" />,
    tvHorizontal: <path d="M4 15h8.5v-1H4zM16.5 15H25v-1h-8.5zM14.5 16c.828 0 1.5-.672 1.5-1.5S15.328 13 14.5 13 13 13.672 13 14.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5S15.881 17 14.5 17z" />,
    tvHorizontalRay: <path d="M8.5 15H25v-1H8.5zM6.5 16c.828 0 1.5-.672 1.5-1.5S7.328 13 6.5 13 5 13.672 5 14.5 5.672 16 6.5 16zm0 1C5.119 17 4 15.881 4 14.5S5.119 12 6.5 12 9 13.119 9 14.5 7.881 17 6.5 17z" />,
    tvVertical: <path d="M15 12.5V4h-1v8.5zM14 16.5V25h1v-8.5zM14.5 16c.828 0 1.5-.672 1.5-1.5S15.328 13 14.5 13 13 13.672 13 14.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5S15.881 17 14.5 17z" />,
    tvCrossline: <path d="M4 15h8.5v-1H4zM16.5 15H25v-1h-8.5zM15 12V3.5h-1V12zM14 16.5V25h1v-8.5zM14.5 16c.828 0 1.5-.672 1.5-1.5S15.328 13 14.5 13 13 13.672 13 14.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5S15.881 17 14.5 17z" />,
    tvParallelChannel: <path d="M8.354 18.354l10-10-.707-.707-10 10zM12.354 25.354l5-5-.707-.707-5 5zM20.354 17.354l5-5-.707-.707-5 5zM19.5 8c.828 0 1.5-.672 1.5-1.5S20.328 5 19.5 5 18 5.672 18 6.5 18.672 8 19.5 8zm0 1C18.119 9 17 7.881 17 6.5S18.119 4 19.5 4 22 5.119 22 6.5 20.881 9 19.5 9zM6.5 21c.828 0 1.5-.672 1.5-1.5S7.328 18 6.5 18 5 18.672 5 19.5 5.672 21 6.5 21zm0 1C5.119 22 4 20.881 4 19.5S5.119 17 6.5 17 9 18.119 9 19.5 7.881 22 6.5 22zM18.5 20c.828 0 1.5-.672 1.5-1.5S19.328 17 18.5 17 17 17.672 17 18.5s.672 1.5 1.5 1.5z" />,
    tvRegressionTrend: <path d="M7.551 17.98l13.284-7.033-.468-.884-13.284 7.033zM6 11.801l16-8.471v4.17h1V1.67L5 11.199v5.301h1zM6 24.67V20.5H5v5.83l18-9.529V11.5h-1v4.699zM5.5 20c.828 0 1.5-.672 1.5-1.5S6.328 17 5.5 17 4 17.672 4 18.5 4.672 20 5.5 20zM22.5 11c.828 0 1.5-.672 1.5-1.5S23.328 8 22.5 8 21 8.672 21 9.5s.672 1.5 1.5 1.5z" />,
    tvFlatTopBottom: <path d="M7.5 23h13v-1h-13zM7.55 13.088l13.29-6.254-.426-.905-13.29 6.254zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25zM5.5 15c.828 0 1.5-.672 1.5-1.5S6.328 12 5.5 12 4 12.672 4 13.5 4.672 15 5.5 15zm0 1C4.119 16 3 14.881 3 13.5S4.119 11 5.5 11 8 12.119 8 13.5 6.881 16 5.5 16zM22.5 24c.828 0 1.5-.672 1.5-1.5S23.328 21 22.5 21 21 21.672 21 22.5 21.672 24 22.5 24zm0 1c-1.381 0-2.5-1.119-2.5-2.5S21.119 20 22.5 20s2.5 1.119 2.5 2.5S23.881 25 22.5 25zM22.5 7c.828 0 1.5-.672 1.5-1.5S23.328 4 22.5 4 21 4.672 21 5.5 21.672 7 22.5 7zm0 1C21.119 8 20 6.881 20 5.5S21.119 3 22.5 3 25 4.119 25 5.5 23.881 8 22.5 8z" />,
    tvDisjointChannel: <path d="M20.534 4.664 7.216 9.365l.333.943 13.318-4.701zM20.802 22.371 7.517 17.682l-.333.943 13.285 4.689zM5.5 12c.828 0 1.5-.672 1.5-1.5S6.328 9 5.5 9 4 9.672 4 10.5 4.672 12 5.5 12zm0 1C4.119 13 3 11.881 3 10.5S4.119 8 5.5 8 8 9.119 8 10.5 6.881 13 5.5 13zM22.5 6c.828 0 1.5-.672 1.5-1.5S23.328 3 22.5 3 21 3.672 21 4.5 21.672 6 22.5 6zm0 1C21.119 7 20 5.881 20 4.5S21.119 2 22.5 2 25 3.119 25 4.5 23.881 7 22.5 7zM5.5 19c.828 0 1.5-.672 1.5-1.5S6.328 16 5.5 16 4 16.672 4 17.5 4.672 19 5.5 19zm0 1C4.119 20 3 18.881 3 17.5S4.119 15 5.5 15 8 16.119 8 17.5 6.881 20 5.5 20zM22.5 25c.828 0 1.5-.672 1.5-1.5S23.328 22 22.5 22 21 22.672 21 23.5 21.672 25 22.5 25z" />,
    tvPitchfork: <path d="M7.275 21.432 19.854 8.853l-.707-.707L6.568 20.725zM6.69 13.397l7.913 7.913.707-.707-7.913-7.913zM7.149 10.558l7.058-7.058-.707-.707-7.058 7.058zM18.149 21.558l7.058-7.058-.707-.707-7.058 7.058zM5.5 24c.828 0 1.5-.672 1.5-1.5S6.328 21 5.5 21 4 21.672 4 22.5 4.672 24 5.5 24zm0 1C4.119 25 3 23.881 3 22.5S4.119 20 5.5 20 8 21.119 8 22.5 6.881 25 5.5 25zM5.5 13c.828 0 1.5-.672 1.5-1.5S6.328 10 5.5 10 4 10.672 4 11.5 4.672 13 5.5 13zm0 1C4.119 14 3 12.881 3 11.5S4.119 9 5.5 9 8 10.119 8 11.5 6.881 14 5.5 14zM16.5 24c.828 0 1.5-.672 1.5-1.5S17.328 21 16.5 21 15 21.672 15 22.5 15.672 24 16.5 24zm0 1c-1.381 0-2.5-1.119-2.5-2.5S15.119 20 16.5 20 19 21.119 19 22.5 17.881 25 16.5 25z" />,
    tvSchiffPitchfork: <path d="M10.275 20.432 21.854 8.853l-.707-.707-11.579 11.579zM8.336 13.043l8.621 8.621.707-.707-8.621-8.621zM9.149 10.558l7.058-7.058-.707-.707-7.058 7.058zM20.149 21.558l7.058-7.058-.707-.707-7.058 7.058zM6.5 23h10v-1h-10zM4.5 24c.828 0 1.5-.672 1.5-1.5S5.328 21 4.5 21 3 21.672 3 22.5 3.672 24 4.5 24zm0 1C3.119 25 2 23.881 2 22.5S3.119 20 4.5 20 7 21.119 7 22.5 5.881 25 4.5 25zM7.5 13c.828 0 1.5-.672 1.5-1.5S8.328 10 7.5 10 6 10.672 6 11.5 6.672 13 7.5 13zm0 1C6.119 14 5 12.881 5 11.5S6.119 9 7.5 9 10 10.119 10 11.5 8.881 14 7.5 14zM18.5 24c.828 0 1.5-.672 1.5-1.5S19.328 21 18.5 21 17 21.672 17 22.5 17.672 24 18.5 24z" />,
    tvModifiedSchiffPitchfork: <path d="M7.854 22.854l14-14-.707-.707-14 14zM8.336 13.043l8.621 8.621.707-.707-8.621-8.621zM9.149 10.558l7.058-7.058-.707-.707-7.058 7.058zM20.149 21.558l7.058-7.058-.707-.707-7.058 7.058zM5.5 23h11v-1h-11zM7.5 13c.828 0 1.5-.672 1.5-1.5S8.328 10 7.5 10 6 10.672 6 11.5 6.672 13 7.5 13zm0 1C6.119 14 5 12.881 5 11.5S6.119 9 7.5 9 10 10.119 10 11.5 8.881 14 7.5 14zM18.5 24c.828 0 1.5-.672 1.5-1.5S19.328 21 18.5 21 17 21.672 17 22.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5S17.119 20 18.5 20 21 21.119 21 22.5 19.881 25 18.5 25zM3.5 24c.828 0 1.5-.672 1.5-1.5S4.328 21 3.5 21 2 21.672 2 22.5 2.672 24 3.5 24z" />,
    tvInsidePitchfork: <path d="M6.5 23h12v-1h-12zM21.596 20.715l3.091-9.66-.952-.305-3.091 9.66zM8.413 22.664l1.95-6.094-.952-.305-1.95 6.094zM11.602 12.695l3.085-9.641-.952-.305-3.085 9.641zM11.783 16.167l6.817 5.454.625-.781-6.817-5.454zM15.976 18.652l3.711-11.598-.952-.305-3.711 11.598zM4.5 24c.828 0 1.5-.672 1.5-1.5S5.328 21 4.5 21 3 21.672 3 22.5 3.672 24 4.5 24zm0 1C3.119 25 2 23.881 2 22.5S3.119 20 4.5 20 7 21.119 7 22.5 5.881 25 4.5 25zM10.5 16c.828 0 1.5-.672 1.5-1.5S11.328 13 10.5 13 9 13.672 9 14.5s.672 1.5 1.5 1.5zm0 1C9.119 17 8 15.881 8 14.5S9.119 12 10.5 12 13 13.119 13 14.5 11.881 17 10.5 17zM20.5 24c.828 0 1.5-.672 1.5-1.5S21.328 21 20.5 21 19 21.672 19 22.5s.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5S19.119 20 20.5 20 23 21.119 23 22.5 21.881 25 20.5 25z" />,
  };
  const glyph = glyphs[iconKey];
  return glyph ? (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="currentColor" aria-hidden="true" focusable="false">
      {glyph}
    </svg>
  ) : null;
}

/** Original TradingView-like line art for the Fibonacci and Gann flyouts. */
function renderFibGlyph(iconKey: DrawingIconKey, size: number): ReactNode | null {
  const glyphs: Partial<Record<DrawingIconKey, ReactNode>> = {
    tvFibRetracement: <><path d="M4 23 22 5M5 6h18M4 12h18M4 18h18M4 23h18" /><circle cx="5" cy="23" r="1.5" /><circle cx="22" cy="5" r="1.5" /></>,
    tvFibExtension: <><path d="m4 21 7-8 5 3 8-11M4 23h20M8 19h16M13 15h11M17 11h7" /><circle cx="4" cy="21" r="1.4" /><circle cx="11" cy="13" r="1.4" /><circle cx="16" cy="16" r="1.4" /></>,
    tvFibChannel: <><path d="m4 20 16-14M7 24 23 10M2 16 18 2M4 20l3 4M20 6l3 4" /><circle cx="4" cy="20" r="1.4" /><circle cx="20" cy="6" r="1.4" /></>,
    tvFibTimeZone: <><path d="M5 4v20M8 8v12M11 6v16M15 3v22M20 7v14M24 5v18" /><path d="M3 24h23" /></>,
    tvFibSpeedFan: <><path d="M5 23 24 4M5 23l19-10M5 23l19-3M5 23l12 1" /><circle cx="5" cy="23" r="1.7" /><path d="M9 23a4 4 0 0 0-4-4M14 23a9 9 0 0 0-9-9" /></>,
    tvTrendFibTime: <><path d="m4 20 6-12 6 8 8-11M4 23h20M7 14v9M11 11v12M16 15v8M23 5v18" /><circle cx="4" cy="20" r="1.3" /><circle cx="10" cy="8" r="1.3" /><circle cx="16" cy="16" r="1.3" /></>,
    tvFibCircles: <><circle cx="13" cy="15" r="10" /><circle cx="13" cy="15" r="6.5" /><circle cx="13" cy="15" r="3" /><path d="M4 23 22 5M13 15h10M13 15V5" /></>,
    tvFibSpiral: <><path d="M14 14c0-1.7 2.6-1.8 2.8 0 .4 3.3-4.1 4.3-6 2-2.8-3.5.1-8.5 4.6-8.5 5.5 0 8.2 6.4 5.4 10.8-3.5 5.5-11.8 5.1-15.1-.1C1.7 12.4 6.1 4.4 12.8 3" /><circle cx="14" cy="14" r="1" /></>,
    tvFibSpeedArcs: <><path d="M4 23a5 5 0 0 1 5-5M4 23a10 10 0 0 1 10-10M4 23a15 15 0 0 1 15-15M4 23a20 20 0 0 1 20-20" /><path d="M4 23h20M4 23V3" /><circle cx="4" cy="23" r="1.4" /></>,
    tvFibWedge: <><path d="M4 23 23 5M4 23l20-4M4 23l13 2M8 19a5 5 0 0 0 2 4M13 14a11 11 0 0 0 4 8M18 9a17 17 0 0 0 6 11" /><circle cx="4" cy="23" r="1.4" /></>,
    tvPitchfan: <><path d="M4 23 20 5M4 23 24 12M4 23l21-2M4 23l18 4" /><path d="M8 19a5 5 0 0 0 2 5M13 13a12 12 0 0 0 4 12M18 7a19 19 0 0 0 6 17" /><circle cx="4" cy="23" r="1.5" /></>,
    tvGannBox: <><rect x="4" y="4" width="20" height="20" /><path d="M4 11h20M4 17h20M11 4v20M17 4v20M4 4l20 20M24 4 4 24" /></>,
    tvGannSquareFixed: <><rect x="5" y="5" width="18" height="18" /><path d="M5 5 23 23M23 5 5 23M14 5v18M5 14h18M9 5v18M5 9h18" /><circle cx="5" cy="5" r="1" /><circle cx="23" cy="23" r="1" /></>,
    tvGannSquare: <><rect x="3.5" y="3.5" width="21" height="21" /><rect x="7" y="7" width="14" height="14" /><rect x="10.5" y="10.5" width="7" height="7" /><path d="M3.5 3.5 24.5 24.5M24.5 3.5 3.5 24.5" /></>,
    tvGannFan: <><path d="M4 23 24 4M4 23 24 9M4 23 24 14M4 23 24 19M4 23 9 4M4 23 15 4" /><circle cx="4" cy="23" r="1.7" /><path d="M8 20h16M12 16h12M16 12h8" /></>,
  };
  const glyph = glyphs[iconKey];
  return glyph ? (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {glyph}
    </svg>
  ) : null;
}
export function DrawingToolIcon({
  iconKey,
  size = 18,
}: {
  iconKey: DrawingIconKey;
  size?: number;
}) {
  const trendGlyph = renderTrendGlyph(iconKey, size);
  if (trendGlyph) return trendGlyph;
  const fibGlyph = renderFibGlyph(iconKey, size);
  if (fibGlyph) return fibGlyph;
  const Icon = DRAWING_ICONS[iconKey];
  return <Icon size={size} aria-hidden="true" />;
}
