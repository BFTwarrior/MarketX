/**
 * Shared type guards.
 *
 * These predicates were duplicated across the codebase: eleven files each
 * carried an identical `isRecord`, including one exported copy in
 * `store/chart/symbolDomain.ts` that nothing imported. A single source means a
 * fix to a guard cannot leave stale copies behind.
 *
 * This module deliberately imports nothing (no path aliases, no runtime
 * dependencies), so it can be reached from files that run outside the bundler,
 * such as the drawing adapters exercised by the Node contract suite.
 */

/** A plain object whose values narrowed down from `unknown` remain unknown. */
export type UnknownRecord = Record<string, unknown>;

/**
 * Narrows `unknown` to a non-null, non-array object.
 *
 * Arrays are excluded because callers use this to read named properties; a
 * numeric index would silently "work" on an array and hide a malformed payload.
 */
export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
