import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getLinePolicy, countLines } from "./rules.mjs";
import { functionIssues, revision } from "./revision.mjs";

// This tree contains the scripts from addyosmani/agent-skills at 57d90c8.
// A new file under the vendor path never inherits the upstream identity.
const reference = "46c6d1eb59f4aaa0a8a05e6dddc257fec965f80b";

export function inspectTool(path, source, policy, pinned) {
  const findings = [];
  if (pinned.has(path)) {
    const header = "blob " + Buffer.byteLength(source) + "\0";
    const id = createHash("sha1").update(header).update(source).digest("hex");
    if (id === pinned.get(path)) return findings;
    findings.push({
      code: "vendor-drift", severity: "error",
      message: "Vendored script differs from the pinned snapshot. Review provenance before updating it.",
    });
  }
  const { maximum, target } = getLinePolicy(path, { lineCount: policy }, source);
  const length = countLines(source);
  if (length > maximum) {
    findings.push({ code: "line-hard", severity: "error", message: "Tool exceeds " + maximum + " lines." });
  } else if (length > target) {
    findings.push({ code: "line-target", severity: "warning", message: "Tool spans " + length + " lines." });
  }
  return [...findings, ...functionIssues(path, source, "", policy)];
}

export function auditTools(root, files, toRepoPath, policy, emit) {
  const pinned = revision(root, reference, path => path.startsWith("tools/agent-skills/"));
  let vendor = 0;
  for (const file of files) {
    const path = toRepoPath(file);
    const issues = inspectTool(path, readFileSync(file, "utf8"), policy, pinned);
    if (!issues.length && pinned.has(path)) vendor++;
    for (const issue of issues) emit(path, issue);
  }
  console.log("Tool scripts: " + files.length + " checked, " + vendor + " match the pinned vendor snapshot.");
}
