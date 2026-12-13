import type { LocaleMeta, Messages } from "./types";
import koChart from "./ko/chart";
import koCopierContinuous from "./ko/copierContinuous";
import koCopierGuide from "./ko/copierGuide";
import koCopierOrders from "./ko/copierOrders";
import koDrawing from "./ko/drawing";
import koDrawingSettings from "./ko/drawingSettings";
import koDrawingSettingsDetails from "./ko/drawingSettingsDetails";
import koExecution from "./ko/execution";
import koIndicators from "./ko/indicators";
import koMarkets from "./ko/markets";
import koWorkspace from "./ko/workspace";

const ko = {
  ...koWorkspace,
  ...koMarkets,
  ...koChart,
  ...koIndicators,
  ...koDrawing,
  ...koDrawingSettings,
  ...koDrawingSettingsDetails,
  ...koCopierGuide,
  ...koCopierContinuous,
  ...koCopierOrders,
  ...koExecution,
} satisfies Messages;

export default ko;

export const localeMeta = {
  label: "한국어",
  locale: "ko-KR",
  browserPrefixes: ["ko"],
} as const satisfies LocaleMeta;
