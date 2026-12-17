import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "vite";

function startupGraph(chunks) {
  const byName = new Map(chunks.map(chunk => [chunk.fileName, chunk]));
  const seen = new Set();
  const visiting = new Set();
  function visit(chunk) {
    if (seen.has(chunk)) return;
    assert(!visiting.has(chunk), "static chunk cycle at " + chunk.fileName);
    visiting.add(chunk);
    for (const name of chunk.imports) {
      const dependency = byName.get(name);
      if (dependency) visit(dependency);
    }
    visiting.delete(chunk);
    seen.add(chunk);
  }
  for (const chunk of chunks) if (chunk.isEntry) visit(chunk);
  return [...seen];
}

test("production keeps optional panels and push SDKs off the initial import graph", async () => {
  const output = await build({ logLevel: "error", build: { write: false } });
  const chunks = [output].flat().flatMap(bundle => bundle.output).filter(file => file.type === "chunk");
  const initial = startupGraph(chunks);
  assert(initial.length > 0);
  const modules = files => files.flatMap(file => Object.keys(file.modules)).map(id => id.replaceAll("\\", "/"));
  const eager = modules(initial);
  const all = modules(chunks);
  for (const fragment of [
    "/settings/ChartSettingsDialog.tsx", "/objectTree/ObjectTreePanel.tsx", "/pine/PineEditor.tsx",
    "/journal/JournalPanel.tsx", "/analytics/AnalyticsPanel.tsx", "/trade/TradeWorkspace.tsx",
    "/alerts/AlertCenter.tsx", "/@firebase/messaging/",
  ]) {
    assert(all.some(id => id.includes(fragment)), "missing from build: " + fragment);
    assert(!eager.some(id => id.includes(fragment)), "loaded at startup: " + fragment);
  }
  for (const chunk of chunks) {
    assert(Buffer.byteLength(chunk.code) <= 500_000, "large JavaScript asset: " + chunk.fileName);
  }
  const bytes = initial.reduce((total, file) => total + Buffer.byteLength(file.code), 0);
  assert(bytes < 2_607_897, "initial JS regressed to the pre-split total: " + bytes);
});
