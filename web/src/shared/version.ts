/**
 * Which version of the game made a thing. A save is a replay that the core plays again and checks by hash, so it opens in the version that made it.
 * Two saves are of the same version when the first two numbers of the core's version are equal (0.3.0 and 0.3.2) and their content is.
 */

export interface GameVersion {
  /** The version of the core, such as `0.3.0`. */
  core: string;
  /** The digest of the content of the scenario: `content_hash` in the header of a replay. */
  content: string;
}

const text = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The version that the header of a replay says made it, or null for a header that does not say. */
export function versionOfHeader(header: unknown): GameVersion | null {
  if (typeof header !== "object" || header === null) return null;
  const { core_version: core, content_hash: content } = header as { core_version?: unknown; content_hash?: unknown };
  return text(core) && text(content) ? { core, content } : null;
}

/** The version that the ready message of a host says it runs, or null before there is one and for a host that does not say its content. */
export function versionOfReady(ready: { coreVersion: string; content?: string } | null | undefined): GameVersion | null {
  if (ready === null || ready === undefined) return null;
  return text(ready.coreVersion) && text(ready.content) ? { core: ready.coreVersion, content: ready.content } : null;
}

/** The first two numbers of a version, or null for one that does not begin with two numbers. */
function numbers(core: string): [number, number] | null {
  const found = /^(\d+)\.(\d+)/.exec(core);
  return found === null ? null : [Number(found[1]), Number(found[2])];
}

/** The part of a version that saves must share: the first two numbers, or the whole of a version that has none. */
export const seriesOf = (core: string): string => numbers(core)?.join(".") ?? core;

export function sameVersion(a: GameVersion | null | undefined, b: GameVersion | null | undefined): boolean {
  return a !== null && a !== undefined && b !== null && b !== undefined && a.content === b.content && seriesOf(a.core) === seriesOf(b.core);
}

/** Whether `a` was made by a later series of the game than `b`, as their numbers say. */
export function isLater(a: GameVersion, b: GameVersion): boolean {
  const [x, y] = [numbers(a.core), numbers(b.core)];
  return x !== null && y !== null && (x[0] - y[0] || x[1] - y[1]) > 0;
}
