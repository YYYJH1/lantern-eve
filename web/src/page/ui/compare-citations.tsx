import { useState } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import type { NotebookEntry } from "../notebook.ts";
import { InkAct } from "./ink.tsx";
import { sourceWords } from "./source-text.ts";

/** Only the notes cited at the time of the reading belong on this page. */
export function CompareCitations({ ids, entries, lang, onReturn }: {
  ids: readonly string[];
  entries: readonly NotebookEntry[];
  lang: Lang;
  onReturn(): void;
}) {
  const [open, setOpen] = useState(false);
  const [pair, setPair] = useState([0, 1]);
  const notes = [...new Set(ids)].flatMap(id => entries.filter(e => e.id === id));
  if (notes.length < 2) return null;
  const selected = pair.every(i => i < notes.length) ? pair : [0, 1];
  function replace(side: number) {
    const next = [...selected];
    do next[side] = (next[side]! + 1) % notes.length;
    while (next[side] === selected[1 - side]);
    setPair(next);
  }
  return <div class="compare-citations">
    <InkAct seed="compare" data-testid="compare-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      {t(open ? "hearing.fold" : "hearing.compare")}
    </InkAct>
    {open && <>
      <div class="citation-pair">
        {selected.map((index, side) => {
          const note = notes[index]!;
          return <div key={side} data-testid="citation-side" data-id={note.id}>
            <b>{sourceWords(note.source, lang)}</b>
            <p>{pick(note.text, lang)}</p>
            {notes.length > 2 && <InkAct seed={note.id} onClick={() => replace(side)}>
              {t(side === 0 ? "hearing.changeLeft" : "hearing.changeRight")}
            </InkAct>}
          </div>;
        })}
      </div>
      <InkAct seed="return" data-testid="compare-return" onClick={onReturn}>{t("hearing.toPart")}</InkAct>
    </>}
  </div>;
}
