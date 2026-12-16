import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { longFunctions } from "./sourcePolicy.mjs";

const archiveCommit = "a18f976293398c5b8c03e2b7416f4096b4f7f169";
const defaultArchive = "/mnt/f/项目/MT5-trading view（旧项目）/源码/MarketLens";

function git(cwd, args, input) {
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"]) delete env[key];
  return execFileSync("git", ["-c", "safe.directory=" + cwd, ...args],
    { cwd, env, input, maxBuffer: 128 * 1024 * 1024 });
}

export function revision(root, ref, include) {
  if (!/^(HEAD(?:\^)?|[a-f0-9]{7,40})$/.test(ref)) throw Error("Expected a Git commit");
  const tree = git(root, ["ls-tree", "-rz", ref]).toString();
  const result = new Map();
  for (const entry of tree.split("\0")) {
    const match = entry.match(/^100\d+ blob (\w+)\t(.+)$/);
    if (match && include(match[2])) result.set(match[2], match[1]);
  }
  return result;
}

export function assertRegistrations(root, ref, policy, baseline) {
  const prior = JSON.parse(git(root, ["show", ref + ":" + policy.path]).toString());
  const allowed = new Map(prior.entries.map(item => [item.path, item]));
  for (const item of baseline.entries) {
    const old = allowed.get(item.path);
    if (!old || old.sha256 !== item.sha256 || item.suppress.some(code => !old.suppress.includes(code))) {
      throw Error("Unapproved legacy registration: " + item.path);
    }
    allowed.delete(item.path);
  }
}

export function changed(root, hash, source) {
  if (!hash) return "";
  const id = createHash("sha1").update("blob " + Buffer.byteLength(source) + "\0").update(source).digest("hex");
  if (id === hash) return undefined;
  return git(root, ["cat-file", "blob", hash]).toString();
}

export function functionIssues(path, source, previous, policy) {
  const { functionTarget, functionHard } = policy;
  const current = longFunctions(path, source, functionTarget);
  const prior = previous === undefined ? current : longFunctions(path, previous, functionHard);
  const counts = new Map();
  for (const item of prior) counts.set(item.text, (counts.get(item.text) ?? 0) + 1);
  return current.map(({ start, length, text }) => {
    const count = counts.get(text) ?? 0;
    const inherited = length > functionHard && count > 0;
    if (inherited) counts.set(text, count - 1);
    return {
      line: start,
      severity: length > functionHard && !inherited ? "error" : "warning",
      code: inherited ? "function-existing" : length > functionHard ? "function-hard" : "function-target",
      message: "Function spans " + length + " lines.",
    };
  });
}

// Compare distinct five-token sequences. Short files use their whole token stream.
export function shingles(source) {
  const tokens = source.match(/[\p{L}\p{N}_$]+|[^\s]/gu) ?? [];
  const result = new Set();
  const width = Math.min(5, tokens.length);
  for (let i = 0; width && i + width <= tokens.length; i++) {
    result.add(tokens.slice(i, i + width).join(" "));
  }
  return result;
}

export function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  if (a.size > b.size) return similarity(b, a);
  let common = 0;
  for (const key of a) if (b.has(key)) common++;
  return common / (a.size + b.size - common);
}

export function compareArchive(additions, threshold, archive = process.env.MARKETX_ARCHIVE || defaultArchive) {
  if (!additions.size) return [];
  const old = revision(archive, archiveCommit, path =>
    /\.(?:[cm]?[jt]sx?|css|scss|rs|go|mq[45]|mqh|py|sql)$/i.test(path));
  if (!old.size) throw Error("Empty archive inventory");
  const pending = [...additions].map(([path, text]) => ({ path, tokens: shingles(text), best: 0 }));
  const ids = [...new Set(old.values())];
  for (let i = 0; i < ids.length; i += 64) {
    const batch = ids.slice(i, i + 64);
    const data = git(archive, ["cat-file", "--batch"], batch.join("\n") + "\n");
    let offset = 0;
    for (const id of batch) {
      const end = data.indexOf(10, offset);
      const [hash, kind, size] = data.toString("ascii", offset, end).split(" ");
      if (hash !== id || kind !== "blob" || !/^\d+$/.test(size)) throw Error("Missing archive blob");
      offset = end + 1;
      const other = shingles(data.toString("utf8", offset, offset + Number(size)));
      offset += Number(size) + 1;
      for (const item of pending) {
        const ratio = Math.min(item.tokens.size, other.size) / Math.max(item.tokens.size, other.size);
        if (ratio > item.best) item.best = Math.max(item.best, similarity(item.tokens, other));
      }
    }
  }
  console.log("Archive comparison: " + pending.length + " new files against " + old.size + " source paths.");
  return pending.filter(item => item.best > threshold).map(item => ({
    path: item.path, severity: "error", code: "archive-similarity",
    message: "Token similarity " + (100 * item.best).toFixed(2) + "% requires owner review.",
  }));
}

const privatePreview = "frontend/src/local-preview/";

export function previewExclusions(files, ignored) {
  const local = new Set(ignored);
  return new Set(files.filter(path => path.startsWith(privatePreview) && local.has(path)));
}

export function ignoredPreviewFiles(root, files) {
  if (!files.some(path => path.startsWith(privatePreview))) return new Set();
  const ignored = git(root, [
    "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", privatePreview,
  ]).toString().split("\0");
  return previewExclusions(files, ignored);
}

// Give jscpd literal paths, never globs derived from private filenames. Keep
// whole directories together except on the walk down to the private root.
export function duplicateScanPaths(files) {
  const paths = new Set();
  for (const file of files) {
    const parts = file.split("/");
    let path = parts[0];
    for (const part of parts.slice(1)) {
      if (!privatePreview.startsWith(path + "/") || path + "/" === privatePreview) break;
      path += "/" + part;
    }
    paths.add(path + "/" === privatePreview ? file : path);
  }
  return [...paths];
}
