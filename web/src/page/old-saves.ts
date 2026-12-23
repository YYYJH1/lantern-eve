/**
 * The saves of other versions of the game. A save opens in the version that made it, so the page does not load them: it lists them, and says where each
 * goes on (`versions.ts`). There are two places for them.
 *
 *   lantern-eve         the store of the versions before this one, whose pages cannot be changed any more. This page reads it, and writes to it
 *                       only to move a save to its front (`moveToFront`). It never creates it and never changes its version.
 *   lantern-eve-saves   the store of this version and of those after it, where each record says which version made it (`SaveMeta.made`).
 */
import { finished, IdbSaveStore, OLD_DB_NAME, REPLAYS, request, SAVES } from "../shared/idb-saves.ts";
import type { SaveMeta } from "../shared/protocol.ts";
import { type GameVersion, isLater, sameVersion, versionOfHeader } from "../shared/version.ts";
import { browserId, replayHash } from "./replays.ts";

export interface OldSave {
  /** Where it is kept: `before` in the store of the versions before (`lantern-eve`), `shared` in the store of this one, left there by another. */
  store: "before" | "shared";
  id: number;
  name: string;
  savedAt: string;
  tick: number;
  version: GameVersion;
}

const text = (value: unknown): value is string => typeof value === "string";

/** A record of a store as a save to show, or null for one that cannot be read. */
export function oldSaveOf(record: unknown, version: GameVersion | null, store: OldSave["store"]): OldSave | null {
  if (typeof record !== "object" || record === null || version === null) return null;
  const { id, name, savedAt, tick } = record as Record<string, unknown>;
  if (!Number.isSafeInteger(id) || !Number.isSafeInteger(tick) || !text(name) || !text(savedAt)) return null;
  return { store, id: id as number, name, savedAt, tick: tick as number, version };
}

/** The version that a record says made it, or null for one that does not. */
function madeBy(record: unknown): GameVersion | null {
  const made = typeof record === "object" && record !== null ? (record as { made?: unknown }).made : undefined;
  if (typeof made !== "object" || made === null) return null;
  const { core, content } = made as { core?: unknown; content?: unknown };
  return text(core) && core !== "" && text(content) && content !== "" ? { core, content } : null;
}

/**
 * What other versions left in the store of this one. A save of this version is not among them, nor one that a later version made: a page that is older than
 * the save cannot say that it is in an older version, and it is on the page of the later one that it is played.
 */
export function othersOf(records: readonly unknown[], own: GameVersion): OldSave[] {
  const saves: OldSave[] = [];
  for (const record of records) {
    const made = madeBy(record);
    if (made === null || sameVersion(made, own) || isLater(made, own)) continue;
    const save = oldSaveOf(record, made, "shared");
    if (save !== null) saves.push(save);
  }
  return saves;
}

/**
 * The link that goes on with a save, from the address of the page of its version: a page of a version before takes the save with the highest number
 * (which `moveToFront` sees to), and a later one is told which save by `?load=`.
 */
export const continueLink = (address: string, save: Pick<OldSave, "store" | "id">): string => (save.store === "before" ? address : `${address}?load=${save.id}`);

/** The link that plays a save as a recording, on the page of its version. */
export const watchLink = (address: string, save: Pick<OldSave, "id">): string => `${address}${replayHash(browserId(save.id))}`;

const timeOf = (savedAt: string): number => {
  const time = Date.parse(savedAt);
  return Number.isNaN(time) ? 0 : time;
};

/** The newest first, by the time a save was made. */
export const byNewest = (a: Pick<OldSave, "id" | "savedAt">, b: Pick<OldSave, "id" | "savedAt">): number => timeOf(b.savedAt) - timeOf(a.savedAt) || b.id - a.id;

/** Whether a save of another version was made after every save of this one. */
export const isNewestOfAll = (old: Pick<OldSave, "savedAt">, ours: readonly Pick<SaveMeta, "savedAt">[]): boolean =>
  ours.every((save) => timeOf(old.savedAt) > timeOf(save.savedAt));

/**
 * The store of the versions before, or null where there is none: an open that names no version asks for an upgrade only for a database that is not
 * there, and the upgrade is given up, which leaves none.
 */
function openBefore(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OLD_DB_NAME);
    let absent = false;
    req.onupgradeneeded = () => {
      absent = true;
      req.transaction?.abort();
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = (event) => {
      event.preventDefault();
      if (absent) resolve(null);
      else reject(req.error ?? new Error("could not open IndexedDB"));
    };
  });
}

const hasStores = (db: IDBDatabase): boolean => db.objectStoreNames.contains(SAVES) && db.objectStoreNames.contains(REPLAYS);

/**
 * The saves of the versions before, each with the version that the header of its replay says. The replays are read one at a time and only their headers
 * are kept, and a save that cannot be read is left out.
 */
async function savesBefore(): Promise<OldSave[]> {
  const db = await openBefore();
  if (db === null) return [];
  try {
    if (!hasStores(db)) return [];
    const records = (await request(db.transaction(SAVES, "readonly").objectStore(SAVES).getAll())) as unknown[];
    const saves: OldSave[] = [];
    for (const record of records) {
      const id = (record as { id?: unknown } | null)?.id;
      if (!Number.isSafeInteger(id)) continue;
      let version: GameVersion | null = null;
      try {
        const row = (await request(db.transaction(REPLAYS, "readonly").objectStore(REPLAYS).get(id as number))) as { replay?: { header?: unknown } } | undefined;
        version = versionOfHeader(row?.replay?.header);
      } catch {
        // A replay that the browser cannot give back.
      }
      const save = oldSaveOf(record, version, "before");
      if (save !== null) saves.push(save);
    }
    return saves;
  } finally {
    db.close();
  }
}

let ownStore: IdbSaveStore | null = null;

/** The saves of versions other than `own`, the newest first. A store that cannot be read has none. */
export async function listOldSaves(own: GameVersion): Promise<OldSave[]> {
  ownStore ??= new IdbSaveStore();
  const [before, shared] = await Promise.all([
    savesBefore().catch(() => []),
    ownStore.list().then(
      (records) => othersOf(records, own),
      () => [],
    ),
  ]);
  return [...before, ...shared].sort(byNewest);
}

/**
 * Moves a save of the store of the versions before to its front, so that *Continue* on their page, which takes the save with the highest number,
 * picks this one: the same record and replay are added under a new number and the old number goes, in one transaction over both stores. A save that
 * has the highest number already is left as it is, and so is one that is not there. Resolves with the number that the save has now, or null.
 */
export async function moveToFront(id: number): Promise<number | null> {
  const db = await openBefore();
  if (db === null) return null;
  try {
    if (!hasStores(db)) return null;
    const tx = db.transaction([SAVES, REPLAYS], "readwrite");
    const done = finished(tx);
    const saves = tx.objectStore(SAVES);
    const replays = tx.objectStore(REPLAYS);
    const highest = await request(saves.openKeyCursor(null, "prev"));
    const record = (await request(saves.get(id))) as (Record<string, unknown> & { id: number }) | undefined;
    const row = (await request(replays.get(id))) as (Record<string, unknown> & { id: number }) | undefined;
    let now: number | null = null;
    if (record !== undefined && row !== undefined) {
      now = id;
      if (highest?.key !== id) {
        const { id: _old, ...rest } = record;
        now = (await request(saves.add(rest))) as number;
        replays.put({ ...row, id: now });
        saves.delete(id);
        replays.delete(id);
      }
    }
    await done;
    return now;
  } finally {
    db.close();
  }
}
