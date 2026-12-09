/**
 * Tool adapters — every plugin is imported for its registration side effect.
 *
 * The import list lives in pluginImports.generated.ts, which
 * scripts/gen-tool-imports.mjs writes from the plugins/ directory. It is
 * generated so that adding a drawing tool never means editing this file — that
 * is what used to make two agents adding two different tools collide on the
 * same lines.
 *
 * To add a new tool:
 *   1. Create plugins/MyNewTool.ts implementing DrawingToolPlugin
 *   2. Add "MyNewTool" to SIDE_EFFECT_IMPORTS in scripts/gen-tool-imports.mjs
 *   3. Run `npm run gen:tool-imports`
 * No other file changes.
 *
 * Import order doesn't matter — all registerTool() calls happen at module load.
 */

import "./pluginImports.generated";

import { assertDrawingToolRegistryComplete } from "./ToolRegistry";

if (process.env.NODE_ENV !== "production") {
  assertDrawingToolRegistryComplete();
}
