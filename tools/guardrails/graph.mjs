import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { zstdDecompressSync } from "node:zlib";

export const sha256 = data => createHash("sha256").update(data).digest("hex");

export function graphFiles(root) {
  const dir = join(root, ".codebase-memory");
  const meta = JSON.parse(readFileSync(join(dir, "artifact.json"), "utf8"));
  const packed = readFileSync(join(dir, "graph.db.zst"));
  if (meta.schema_version !== 2 || meta.project !== "MarketX" || meta.compressed_size !== packed.length) {
    throw Error("Invalid graph metadata or compressed size");
  }
  const bytes = zstdDecompressSync(packed, { maxOutputLength: 512 * 1024 * 1024 });
  if (bytes.length !== meta.original_size) throw Error("Graph size mismatch");
  const temp = mkdtempSync(join(tmpdir(), "marketx-graph-"));
  try {
    const path = join(temp, "snapshot.db");
    writeFileSync(path, bytes);
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
      for (const table of ["nodes", "edges"]) {
        const { count } = db.prepare("SELECT count(*) AS count FROM " + table + " WHERE project = ?").get(meta.project);
        if (count !== meta[table] || count < 1) throw Error("Graph count mismatch: " + table);
      }
      const rows = db.prepare("SELECT rel_path, sha256 FROM file_hashes WHERE project = ?").all(meta.project);
      return uniqueHashes(rows);
    } finally {
      db.close();
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function graphMismatches(hashes, sources, isSource) {
  const failures = [];
  for (const [path, digest] of sources) {
    if (hashes.get(path) !== digest) failures.push(path);
  }
  for (const path of hashes.keys()) {
    if (isSource(path) && !sources.has(path)) failures.push(path);
  }
  return failures;
}

export function uniqueHashes(rows) {
  const result = new Map();
  for (const { rel_path: path, sha256: digest } of rows) {
    if (!path || result.has(path) || !/^[a-f0-9]{64}$/.test(digest)) {
      throw Error("Duplicate or invalid graph entry: " + path);
    }
    result.set(path, digest);
  }
  return result;
}
