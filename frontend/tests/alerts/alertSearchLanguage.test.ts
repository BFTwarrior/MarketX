import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

/**
 * HOOK-004 — search in the alert center must match the wording of the language
 * currently selected.
 *
 * The filter memo matches against `alertConditionText(alert, copy)`, where
 * `copy` translates legacy strings for the active language. `copy` is itself
 * memoised on `language`, so it changes identity exactly when the user switches
 * language. That identity was missing from the filter's dependency list, so
 * after a switch the memo kept its previous result and a query in the new
 * language matched nothing until the query string itself changed.
 *
 * Source assertion because this repository has no React or DOM test renderer;
 * the memo's dependency list is the observable behaviour that decides whether
 * the filter is recomputed.
 */

const SOURCE = "src/components/alerts/AlertCenter.tsx";

function readSource(): string {
  return readFileSync(SOURCE, "utf8");
}

test("the alert filter re-runs when the active language's copy changes", () => {
  const source = readSource();
  // Locate the filter memo: it is the one that ends with a sort on createdAt.
  const memo = source.match(
    /const filteredAlerts = useMemo\(\(\) => \{[\s\S]*?\}, \[([^\]]*)\]\);/,
  );
  assert.ok(memo, "expected the filteredAlerts memo");
  const entries = memo[1].split(",").map((entry) => entry.trim());
  assert.ok(
    entries.includes("copy"),
    `copy must be a dependency, otherwise a language switch never refreshes what the search matches (got: ${entries.join(", ")})`,
  );
});

test("copy changes identity when the language changes", () => {
  const source = readSource();
  // The dependency only helps if `copy` is actually keyed on the language. A
  // fresh function every render would recompute the filter on every keystroke
  // of unrelated state; a never-changing one would not fix the bug at all.
  assert.match(
    source,
    /const copy = useCallback\(\s*\(text: string\) => translateLegacyCopy\(language, text\),\s*\[language\],\s*\)/,
  );
});

test("the filter matches against the translated condition text", () => {
  const source = readSource();
  // Without this, adding `copy` to the dependencies would be a no-op.
  assert.match(source, /alertConditionText\(alert, copy\)/);
  assert.doesNotMatch(
    source,
    /react-hooks\/exhaustive-deps\s*\n\s*\}, \[alerts, query, newestFirst, copy\]\);/,
  );
});
