import { useLayoutEffect, useRef } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import { interview, type PencilNote, questionFor, READINGS, type Reading, weigh } from "../case-notes.ts";
import type { Observation } from "../notebook.ts";
import type { Play } from "../play.ts";
import { InkAct } from "./ink.tsx";
import { sourceWords } from "./source-text.ts";

interface Props {
  anchor: Observation;
  notes: Observation[];
  play: Play;
  lang: Lang;
  onStart(note: Observation): void;
  onClose(): void;
  onStatement?: () => void;
}

function Original({ note, lang }: { note: Observation; lang: Lang }) {
  const exchange = interview(note);
  return (
    <section data-testid="case-original" data-kind={note.kind}>
      <h4>{sourceWords(note.source, lang)}</h4>
      <p>{pick(note.text, lang)}</p>
      {exchange ? (
        <details class="case-talk" key={note.entry + exchange.part} data-testid={`case-talk-${exchange.part}`}>
          <summary>{t("case.talk.read")}</summary>
          <p><b>{t("clarify.exchange.manager")}</b>{t(`case.talk.${exchange.part}.ask`)}</p>
          <p><b>{pick(exchange.who, lang)}</b>{t(`case.talk.${exchange.part}.reply`)}</p>
          <details>
            <summary>{t(`case.talk.${exchange.part}.press`)}</summary>
            <p><b>{pick(exchange.who, lang)}</b>{t(`case.talk.${exchange.part}.limit`)}</p>
          </details>
        </details>
      ) : null}
    </section>
  );
}

export function CaseReview({ anchor, notes, play, lang, onStart, onClose, onStatement }: Props) {
  const topic = questionFor(anchor.kind);
  const saved = play.state.caseNotes[anchor.kind];
  const others = notes.filter((o) => o.kind !== anchor.kind);
  const other = others.find((o) => o.kind === saved?.other);
  const checking = saved !== undefined && saved.answer !== null;
  const selecting = saved !== undefined && !checking;
  const verdict = weigh(anchor.kind, other?.kind ?? null);
  const result = !checking ? "" : saved.answer === verdict.holds ? "correct" : "wrong";
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [anchor.kind, selecting, checking]);

  const save = (choice: PencilNote | null): void => {
    if (choice === null) delete play.state.caseNotes[anchor.kind];
    else play.state.caseNotes[anchor.kind] = choice;
    play.touch();
  };
  const answer = (value: Reading): void => {
    if (saved === undefined) save({ first: value, other: null, answer: null });
    else save({ ...saved, answer: value });
  };
  const again = () => {
    if (saved === undefined) return;
    save(checking ? { first: saved.first, other: null, answer: null } : null);
  };
  const heardWatch = notes.some(({ kind }) => kind === "pole" || kind === "overflow" || kind === "crossing");
  const lead = heardWatch ? null : topic === "steps" || topic === "lamp" ? "watch" : topic;
  const order = topic === "steps" || topic === "river" ? [...READINGS].reverse() : READINGS;
  return (
    <section class="deduction-review case-review" data-testid="case-review" data-step={checking ? "check" : selecting ? "pair" : "first"}>
      <header class="deduction-head">
        <h3 ref={heading} tabIndex={-1}>{t(`case.question.${topic}`)}</h3>
        <InkAct seed="case-close" data-testid="case-close" onClick={onClose}>{t("deduction.close")}</InkAct>
      </header>
      <div class="deduction-body" data-state={result}>
        <div class="deduction-records">
          <Original note={anchor} lang={lang} />
          {other ? <Original note={other} lang={lang} /> : null}
        </div>
        {saved ? <p class="case-first" data-testid="case-first">{t("case.first", { thought: t(`case.${topic}.${saved.first}`) })}</p> : null}
        {selecting ? (
          <>
            {others.length > 0 ? (
              <>
                <h4>{t("case.pick")}</h4>
                <div class="case-candidates">
                  {others.map((note) => (
                    <button type="button" class="deduction-answer" key={note.kind} data-testid={`case-other-${note.kind}`}
                      onClick={() => save({ ...saved, other: note.kind, answer: saved.first })}>
                      <span class="deduction-attribution">{sourceWords(note.source, lang)}</span>
                      {pick(note.text, lang)}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {lead && (others.length === 0 || topic === "steps" || topic === "river") ?
              <p data-testid="case-lead">{t(`case.lead.${lead}`)}</p> : null}
            <InkAct seed="case-alone" data-testid="case-alone" onClick={() => save({ ...saved, answer: saved.first })}>{t("case.alone")}</InkAct>
          </>
        ) : (
          <>
            <h4>{t(checking ? "case.reconsider" : "case.choose")}</h4>
            <div class="deduction-answers">
              {order.map((value) => (
                <button type="button" key={value} class="deduction-answer" data-testid={`case-answer-${value}`}
                  aria-pressed={saved?.answer === value} onClick={() => answer(value)}>{t(`case.${topic}.${value}`)}</button>
              ))}
            </div>
          </>
        )}
        {checking ? (
          <p class="deduction-feedback" data-testid="case-feedback" data-state={result} role="status">
            <strong class="case-seal">{t(result === "correct" ? "case.holds" : "case.recheck")}</strong>
            {result === "wrong" && saved.answer === "certain"
              ? t(`case.ask.${topic}`)
              : t(`case.why.${verdict.why}`)}
          </p>
        ) : null}
        <div class="deduction-actions">
          {saved ? <InkAct seed="case-back" data-testid="case-back" onClick={again}>{t(checking ? "case.swap" : "deduction.back")}</InkAct> : null}
          {other && questionFor(other.kind) !== topic ? (
            <InkAct seed="case-next" data-testid="case-switch" onClick={() => onStart(other)}>{t(`case.open.${questionFor(other.kind)}`)}</InkAct>
          ) : null}
          {result === "correct" && onStatement ? <InkAct seed="case-statement" data-testid="case-statement" onClick={onStatement}>{t("case.statement")}</InkAct> : null}
        </div>
      </div>
    </section>
  );
}
