import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { assertRegistrations, changed, compareArchive, functionIssues, revision } from "./revision.mjs";
import { graphFiles, graphMismatches, sha256 } from "./graph.mjs";

const startingCommit = "46c6d1eb59f4aaa0a8a05e6dddc257fec965f80b";

function archiveChecks(root, additions, threshold) {
  if (!additions.size) return [];
  const file = join(root, "tools/guardrails/archive-checks.json");
  const evidence = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const digests = Object.fromEntries([...additions].map(([path, source]) => [path, sha256(source)]));
  // Hosted PRs have no access to the owner's private checkout. Require reviewable
  // evidence for the exact public content. Local checks always repeat the scan.
  if (process.env.GITHUB_ACTIONS === "true") {
    return Object.keys(digests).filter(path => evidence[path] !== digests[path]).map(path => ({
      path, severity: "error", code: "archive-evidence", message: "Run the local archive scan and review its evidence.",
    }));
  }
  const issues = compareArchive(additions, threshold);
  if (!issues.length && process.argv.includes("--record-archive")) {
    writeFileSync(file, JSON.stringify(digests, null, 2) + "\n");
  }
  if (!issues.length && !process.argv.includes("--record-archive") &&
      Object.keys(digests).some(path => evidence[path] !== digests[path])) {
    throw Error("Record the verified archive scan with npm run guardrails -- --record-archive before indexing");
  }
  return issues;
}

export function audit(root, sources, config, baseline, emit) {
  const isProduct = path => config.source.roots.some(dir => path.startsWith(dir + "/")) &&
    config.source.extensions.includes(extname(path).toLowerCase());
  const isTool = path => path.startsWith("tools/guardrails/") && /\.(mjs|json)$/.test(path);
  assertRegistrations(root, startingCommit, config.baseline, baseline);
  const original = revision(root, startingCommit, isProduct);
  const additions = new Map();
  const hashes = new Map();
  let debt = 0;
  let warnings = 0;
  for (const [path, source] of sources) {
    hashes.set(path, sha256(source));
    if (!original.has(path)) additions.set(path, source);
    const previous = changed(root, original.get(path), source);
    for (const issue of functionIssues(path, source, previous, config.lineCount)) {
      if (issue.code === "function-existing") debt++;
      if (issue.code === "function-target") warnings++;
      emit(path, issue);
    }
  }
  console.log("Functions: " + debt + " unchanged over limit, " + warnings + " in review range.");
  for (const item of baseline.entries) {
    if (hashes.get(item.path) !== item.sha256) {
      emit(item.path, { severity: "warning", code: "stale-registration", message: "No exact match. No suppression applied." });
    }
  }
  for (const issue of archiveChecks(root, additions, config.duplication.archiveThreshold)) emit(issue.path, issue);
  for (const name of readdirSync(join(root, "tools/guardrails"), { recursive: true })) {
    const path = "tools/guardrails/" + name;
    if (isTool(path)) hashes.set(path, sha256(readFileSync(join(root, path))));
  }
  const graph = graphFiles(root);
  const mismatches = graphMismatches(graph, hashes, path => isProduct(path) || isTool(path));
  for (const path of mismatches) emit(path, {
    severity: "error", code: "graph-source", message: "Rebuild the graph from the intended source tree.",
  });
}
