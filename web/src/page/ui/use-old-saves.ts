import { useCallback, useEffect, useState } from "preact/hooks";
import type { GameVersion } from "../../shared/version.ts";
import { listOldSaves, type OldSave } from "../old-saves.ts";
import { fetchVersions, type KeptVersion } from "../versions.ts";

/**
 * The saves of other versions than `own`, the newest first. They are listed while the part of the page that shows them is on (`active`), and again
 * when the browser brings the page back as it was, after the link of an old save was followed and the Back button was pressed. `refresh` lists
 * them again after a move has given a save another number.
 */
export function useOldSaves(own: GameVersion | null, active: boolean): { saves: OldSave[]; refresh: () => void } {
  const [saves, setSaves] = useState<OldSave[]>([]);
  const core = own?.core;
  const content = own?.content;
  const refresh = useCallback((): void => {
    if (core === undefined || content === undefined) return;
    void listOldSaves({ core, content }).then(setSaves);
  }, [core, content]);
  useEffect(() => {
    if (!active) return;
    refresh();
    const back = (event: PageTransitionEvent): void => {
      if (event.persisted) refresh();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [active, refresh]);
  return { saves, refresh };
}

/** The versions that the site keeps, asked for once there is a save to find the address of (`needed`). Null until the answer is there. */
export function useKeptVersions(needed: boolean): KeptVersion[] | null {
  const [versions, setVersions] = useState<KeptVersion[] | null>(null);
  useEffect(() => {
    if (!needed) return;
    let live = true;
    void fetchVersions().then((found) => {
      if (live) setVersions(found);
    });
    return () => {
      live = false;
    };
  }, [needed]);
  return versions;
}
