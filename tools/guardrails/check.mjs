import { duplicateScanPaths, ignoredPreviewFiles } from "./revision.mjs";
import { auditTools } from "./tooling.mjs";
import { audit } from "./audit.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { inspectSourceFile } from "./rules.mjs";

const scriptDirectory = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = resolve(scriptDirectory, "../..");
const config = JSON.parse(readFileSync(join(scriptDirectory, "config.json"), "utf8"));
const legacyBaseline = JSON.parse(readFileSync(join(repoRoot, config.baseline.path), "utf8"));
const ignoredDirectories = new Set(config.source.ignoredDirectories);
const sourceExtensions = new Set(config.source.extensions);

function collectSourceFiles(rootPath, extensions = sourceExtensions) {
  const files = [];
  const pending = [rootPath];

  while (pending.length > 0) {
    const currentPath = pending.pop();
    const entries = readdirSync(currentPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absolutePath = join(currentPath, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) pending.push(absolutePath);
        continue;
      }
      if (entry.isFile() && extensions.has(extname(entry.name).toLowerCase())) {
        files.push(absolutePath);
      }
    }
  }

  return files.sort();
}

function toRepoPath(absolutePath) {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function reportFinding(relativePath, item) {
  const label = item.line === undefined ? relativePath : `${relativePath}:${item.line}`;
  const level = item.severity === "error" ? "ERROR" : "WARN ";
  console.log(`${level} ${label} [${item.code}] ${item.message}`);
}

const existingRoots = config.source.roots
  .map((root) => resolve(repoRoot, root))
  .filter((root) => existsSync(root));
const candidates = existingRoots.flatMap(root => collectSourceFiles(root));
const localPreview = ignoredPreviewFiles(repoRoot, candidates.map(toRepoPath));
const sourceFiles = candidates.filter(path => !localPreview.has(toRepoPath(path)));
if (localPreview.size) console.log("Private untracked preview files:", localPreview.size);
let errorCount = 0;
let warningCount = 0;

const sources = new Map();
function record(path, item) {
  reportFinding(path, item);
  if (item.severity === "error") errorCount++;
  else warningCount++;
}

for (const absolutePath of sourceFiles) {
  const relativePath = toRepoPath(absolutePath);
  const source = readFileSync(absolutePath, "utf8");
  sources.set(relativePath, source);
  for (const item of inspectSourceFile(relativePath, source, config, legacyBaseline)) {
    record(relativePath, item);
  }
}

if (!sourceFiles.length) throw Error("Empty source inventory");
audit(repoRoot, sources, config, legacyBaseline, record);
const toolExtensions = new Set([...sourceExtensions, ".py", ".sh", ".ps1"]);
const scripts = collectSourceFiles(join(repoRoot, "tools"), toolExtensions);
auditTools(repoRoot, scripts, toRepoPath, config.lineCount, record);

if (sourceFiles.length > 0) {
  const jscpdPath = join(repoRoot, "node_modules", "jscpd", "run-jscpd.js");
  if (!existsSync(jscpdPath)) {
    console.error("ERROR jscpd is not installed. Run npm ci from the repository root.");
    errorCount += 1;
  } else {
    const duplicateConfig = {
      threshold: config.duplication.threshold,
      minTokens: config.duplication.minTokens,
      minLines: config.duplication.minLines,
      formats: config.duplication.formats,
      reporters: ["console"],
      ignore: config.duplication.ignorePatterns,
    };
    const temporaryConfig = join(tmpdir(), `marketx-jscpd-${process.pid}.json`);
    writeFileSync(temporaryConfig, JSON.stringify(duplicateConfig), "utf8");

    let result;
    try {
      result = spawnSync(
        process.execPath,
        [jscpdPath, "--config", temporaryConfig, "--no-gitignore", ...duplicateScanPaths(sources.keys())],
        { cwd: repoRoot, stdio: "inherit", shell: false },
      );
    } finally {
      try {
        unlinkSync(temporaryConfig);
      } catch {}
    }

    if (result.error) {
      console.error(`ERROR Unable to run jscpd: ${result.error.message}`);
      errorCount += 1;
    } else if (result.status !== 0) {
      errorCount += 1;
    }
  }
}

console.log(`Guardrail summary: ${sourceFiles.length} source files, ${warningCount} warning(s), ${errorCount} error(s).`);
process.exitCode = errorCount === 0 ? 0 : 1;
