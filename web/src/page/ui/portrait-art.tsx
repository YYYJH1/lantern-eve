import { useEffect, useState } from "preact/hooks";

/** `stern` after an answer that turned the player down or cost hearts, `plain` again after the next friendly one. */
export type Mood = "plain" | "stern";

type Drawings = typeof import("./portrait-cuts.ts");

let drawings: Drawings | null = null;
let fetching: Promise<Drawings | null> | null = null;

/**
 * Fetches the drawings, which are a file of their own. The page does this when the town opens, so that they are there before the first talk.
 * Resolves to null where they could not be fetched, and the next call tries again.
 */
export function fetchPortraits(): Promise<Drawings | null> {
  fetching ??= import("./portrait-cuts.ts").then(
    (module) => (drawings = module),
    () => (fetching = null),
  );
  return fetching;
}

/**
 * The portrait of a person on the sheet of a talk, cut from coloured paper: the clothes have the colours of their figure on the map, and the
 * paper of the page shows through the cuts. Nothing where there is no drawing of them or it is not here yet: the slot then has the head and
 * shoulders of their figure, or the seal of their surname.
 */
export function PortraitArt({ id, mood }: { id: string; mood: Mood }) {
  const [here, setHere] = useState(drawings);
  useEffect(() => {
    let current = true;
    void fetchPortraits().then((module) => {
      if (current) setHere(module);
    });
    return () => {
      current = false;
    };
  }, [id]);
  const cuts = here?.PORTRAITS[id];
  if (here === null || cuts === undefined) return null;
  return (
    <svg class="cut-portrait" viewBox={`0 0 ${here.PORTRAIT_W} ${here.PORTRAIT_H}`} data-testid="cut-portrait" data-person={id} data-mood={mood} aria-hidden="true">
      {[...cuts.back, ...cuts[mood], ...cuts.front].map(([paper, d], i) => (
        <path key={i} data-paper={paper} fill={paper === "page" ? "var(--paper)" : here.PAPERS[paper]} d={d} />
      ))}
    </svg>
  );
}
