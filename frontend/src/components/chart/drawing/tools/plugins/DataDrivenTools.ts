/** Data-driven drawing tool registration and stable geometry exports. */
import { registerTool } from "../ToolRegistry";
import { anchoredVwapTool } from "./anchoredVwapTool";
import { regressionTrendTool } from "./regressionTrendTool";
import { profileTool } from "./volumeProfileTool";
import { patternTool } from "./patternTools";

registerTool(anchoredVwapTool);
registerTool(regressionTrendTool);
registerTool(profileTool("fixedVolumeProfile"));
registerTool(profileTool("anchoredVolumeProfile"));
registerTool(patternTool("barsPattern"));
registerTool(patternTool("ghostFeed"));

export { projectRegressionTrendGeometry, type RegressionTrendProjectedGeometry } from "./regressionTrendTool";
export { projectVolumeProfileGeometry, type VolumeProfileProjectedRow, type VolumeProfileProjectedLine, type VolumeProfileProjectedGeometry } from "./volumeProfileTool";
export { normalizedPattern, ghostFeedCandleGeometry, type PatternPoint, type GhostFeedCandleGeometry } from "./patternTools";
export type { XY } from "./dataDrivenToolHelpers";
