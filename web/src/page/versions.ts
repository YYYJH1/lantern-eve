/**
 * Where the older versions of the game are on this site. A save opens in the version that made it, so a site may keep the builds of earlier versions
 * beside the page, each in a folder of its own, and name them in `versions.json` (`scripts/assemble-site.mjs` writes both):
 *
 *   {"versions":[{"version":"0.2.0","content":"<digest>","path":"v0.2.0/"}]}
 *
 * The paths are relative to the page that reads the file. A site without the file keeps no earlier version.
 */
import { type GameVersion, seriesOf } from "../shared/version.ts";

export interface KeptVersion {
  version: string;
  content: string;
  /** The folder of the build, from the page: `v0.2.0/`, or `../v0.2.0/` from a page that is itself in such a folder. */
  path: string;
}

/** A folder of a kept build, below the page or beside its own folder: an address that cannot leave the site. */
const PATH = /^(\.\.\/)?v[0-9A-Za-z.-]+\/$/;

const text = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The versions that a `versions.json` names. An entry that is not whole, or whose path is not such a folder, is left out. */
export function readVersions(data: unknown): KeptVersion[] {
  const list = typeof data === "object" && data !== null ? (data as { versions?: unknown }).versions : undefined;
  if (!Array.isArray(list)) return [];
  const versions: KeptVersion[] = [];
  for (const raw of list as unknown[]) {
    if (typeof raw !== "object" || raw === null) continue;
    const { version, content, path } = raw as { version?: unknown; content?: unknown; path?: unknown };
    if (text(version) && text(content) && text(path) && PATH.test(path)) versions.push({ version, content, path });
  }
  return versions;
}

/**
 * The address of the version that opens a save, resolved against the address of the page (`base`), or null where the site keeps none: the content must
 * be the same and the first two numbers of the version too. The very version is taken where the site has it, else the last of the same two numbers.
 */
export function addressOf(versions: readonly KeptVersion[], save: GameVersion, base: string): string | null {
  const fit = versions.filter((kept) => kept.content === save.content && seriesOf(kept.version) === seriesOf(save.core));
  const found = fit.find((kept) => kept.version === save.core) ?? fit.at(-1);
  return found === undefined ? null : new URL(found.path, base).href;
}

let asked: Promise<KeptVersion[] | null> | null = null;

/**
 * The versions that this site keeps, asked for once. The page asks only when it has a save of an older version to show, so that a site that keeps
 * none, and has no file, sees no request that fails on a page with nothing to show. Null where no answer came (no network, or a fault of the server):
 * that is no word that a version is gone, and the next save that is shown asks again.
 */
export function fetchVersions(): Promise<KeptVersion[] | null> {
  asked ??= fetch(new URL("versions.json", document.baseURI), { cache: "no-cache", credentials: "omit" })
    .then(async (response) => {
      if (response.status >= 500) throw new Error(`versions.json: ${response.status}`);
      // A site without the file keeps no earlier version, and so does one whose file cannot be read.
      return response.ok ? readVersions(await response.json().catch(() => null)) : [];
    })
    .catch(() => {
      asked = null;
      return null;
    });
  return asked;
}

/**
 * What the build of this page says of itself (`core/manifest.json`, which `scripts/prepare-assets.mjs` writes), or null where it says nothing.
 * For a page that has no game running to ask.
 */
export async function builtVersion(): Promise<GameVersion | null> {
  try {
    const response = await fetch(new URL("core/manifest.json", document.baseURI), { cache: "no-cache" });
    if (!response.ok) return null;
    const { version, content } = (await response.json()) as { version?: unknown; content?: unknown };
    return text(version) && text(content) ? { core: version, content } : null;
  } catch {
    return null;
  }
}
